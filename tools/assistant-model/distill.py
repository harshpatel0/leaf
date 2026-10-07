"""
Distils a sentence-embedding teacher (all-MiniLM-L6-v2) into Leaf Assistant's tiny static model, and trains the classes on top.

The shipped file format does not change (leaf-embed.bin v1: a word-piece table + one linear layer, so EmbeddingModel.kt is
untouched); only the table gets wider (DIM below, so the file uses the 15 MB budget) and better. Two ideas:

  1. Initialise the table from the teacher: each word piece's row starts as the teacher's embedding of that piece on its own
     (the "model2vec" trick), so words the phrases never used still sit near their synonyms.
  2. While training, a projection of the student's sentence vector is pulled toward the teacher's vector for the same phrase
     (cosine loss), alongside the class loss - the student learns what the teacher knows about which phrasings mean the same.

    python distill.py --measure            # train on training templates, report accuracy on held-out templates
    python distill.py --measure --init old # same, starting from the old table (the baseline)
    python distill.py                      # train on everything, write out/leaf-embed.bin

Run in the venv (needs torch + transformers; the teacher is cached in hf/, its embeddings in cache/).
"""
import argparse
import hashlib
import os
import sys
import time

import numpy as np
import torch
import torch.nn.functional as F

import data
import train as base

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, 'cache')
TEACHER = 'sentence-transformers/all-MiniLM-L6-v2'
DIM = 480  # 29528 pieces x 480 = 14.2 MB of int8; the file lands near 14.7 MB under the 15 MB limit


def teacher_embed(texts, tag):
    """(len(texts), 384) unit vectors from the teacher; cached on disk by a hash of the texts."""
    os.makedirs(CACHE, exist_ok=True)
    key = hashlib.sha1('\n'.join(texts).encode()).hexdigest()[:16]
    path = os.path.join(CACHE, f'{tag}-{key}.npy')
    if os.path.exists(path):
        return np.load(path)
    from transformers import AutoModel, AutoTokenizer
    tok = AutoTokenizer.from_pretrained(TEACHER, cache_dir=os.path.join(HERE, 'hf'))
    model = AutoModel.from_pretrained(TEACHER, cache_dir=os.path.join(HERE, 'hf')).eval()
    out = []
    t0 = time.time()
    with torch.no_grad():
        for s in range(0, len(texts), 256):
            enc = tok(texts[s:s + 256], padding=True, truncation=True, max_length=64, return_tensors='pt')
            h = model(**enc).last_hidden_state
            m = enc['attention_mask'].unsqueeze(-1).float()
            v = (h * m).sum(1) / m.sum(1).clamp(min=1)
            out.append(F.normalize(v, dim=1).numpy())
            if (s // 256) % 40 == 0:
                print(f'    teacher {s}/{len(texts)} ({time.time() - t0:.0f}s)', flush=True)
    arr = np.concatenate(out).astype(np.float32)
    np.save(path, arr)
    return arr


def init_table(src, how):
    """(vocab, DIM) float table."""
    V = len(src.tokens)
    E = np.zeros((V, DIM), dtype=np.float32)
    if how == 'old':
        old = src.table.astype(np.float32) * src.scales[:, None]
        E[:, :old.shape[1]] = old
        return E
    pieces = [t[2:] if t.startswith('##') else t for t in src.tokens]
    pieces = [p if not (p.startswith('[') and p.endswith(']')) else '' for p in pieces]
    t = teacher_embed(pieces, 'pieces')  # (V, 384)
    E[:, :t.shape[1]] = t
    # The remaining columns start as small noise so they can learn what the teacher's space cannot hold.
    rng = np.random.default_rng(1)
    E[:, t.shape[1]:] = rng.standard_normal((V, DIM - t.shape[1])).astype(np.float32) * 0.01
    if how == 'both':
        old = src.table.astype(np.float32) * src.scales[:, None]
        E[:, t.shape[1]:t.shape[1] + 96] = old[:, :96] * (1.0 / max(np.abs(old).max(), 1e-6))
    return E


def pack(rows):
    flat = [i for r in rows for i in r]
    offsets = np.cumsum([0] + [len(r) for r in rows[:-1]])
    return torch.tensor(flat, dtype=torch.long), torch.tensor(offsets, dtype=torch.long)


def run(src, rows, y, tvec, n_cls, init, epochs, lam, seed=0, lr=3e-3, log=True, smooth=0.05, eval_rows=None, eval_y=None, wdrop=0.0, anchor=1.0, challenge=None, tie=0.0):
    torch.manual_seed(seed)
    E = torch.nn.Parameter(torch.tensor(init_table(src, init)))
    W = torch.nn.Parameter(torch.randn(DIM, n_cls) * 0.02)
    b = torch.nn.Parameter(torch.zeros(n_cls))
    P = torch.nn.Parameter(torch.randn(DIM, tvec.shape[1]) * 0.02)
    # The table moves slower than the heads (it carries the teacher's knowledge), and decays back toward its start.
    E0 = E.detach().clone()
    opt = torch.optim.Adam([{'params': [E], 'lr': lr * 0.25}, {'params': [W, b, P], 'lr': lr}])
    tv = torch.tensor(tvec)
    yv = torch.tensor(y)
    n = len(rows)
    steps = epochs * ((n + 255) // 256)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=[lr * 0.25, lr], total_steps=steps, pct_start=0.15)
    order = np.arange(n)
    rng = np.random.default_rng(seed)

    def sentence(batch_rows):
        ids, off = pack(batch_rows)
        m = F.embedding_bag(ids, E, off, mode='mean')
        return F.normalize(m, dim=1)

    for epoch in range(epochs):
        rng.shuffle(order)
        tot, cor, dsum = 0.0, 0, 0.0
        for s in range(0, n, 256):
            idx = order[s:s + 256]
            batch_rows = [rows[i] for i in idx]
            if wdrop > 0:
                # Word dropout: the model sees the phrase with some pieces missing, so it can't lean on one trigger word.
                batch_rows = [[t for t in r if rng.random() >= wdrop] or r for r in batch_rows]
            s_vec = sentence(batch_rows)
            z = s_vec @ W + b
            ce = F.cross_entropy(z, yv[idx], label_smoothing=smooth)
            if tie > 0:
                # The head also reads the teacher's own vector (padded), so what it learns about words transfers to words
                # the phrases never used, once the table has learned to put the student's sentence near the teacher's.
                dl = 1 - F.cosine_similarity(s_vec[:, :tv.shape[1]], tv[idx], dim=1).mean()
                zt = F.pad(tv[idx], (0, DIM - tv.shape[1])) @ W + b
                ce = ce + tie * F.cross_entropy(zt, yv[idx], label_smoothing=smooth)
            else:
                dl = 1 - F.cosine_similarity(s_vec @ P, tv[idx], dim=1).mean()
            loss = ce + lam * dl + 1e-4 * anchor * ((E - E0) ** 2).mean() * 1000
            opt.zero_grad()
            loss.backward()
            opt.step()
            sched.step()
            tot += float(ce) * len(idx)
            dsum += float(dl) * len(idx)
            cor += int((z.argmax(1) == yv[idx]).sum())
        if log and (epoch % 4 == 3 or epoch == epochs - 1):
            msg = f'  epoch {epoch + 1:>2}: ce {tot / n:.3f}  distill {dsum / n:.3f}  acc {cor / n:.3f}'
            if eval_rows is not None:
                with torch.no_grad():
                    acc = float((((sentence(eval_rows) @ W + b).argmax(1)) == torch.tensor(eval_y)).float().mean())
                msg += f'  held-out {acc:.3f}'
            if challenge is not None:
                with torch.no_grad():
                    cz = (sentence(challenge[0]) @ W + b).argmax(1).numpy()
                msg += f'  challenge {float((cz == challenge[1]).mean()):.3f}'
            print(msg, flush=True)
    return E.detach().numpy(), W.detach().numpy(), b.detach().numpy()


def predict(E, W, b, rows):
    ids, off = pack(rows)
    with torch.no_grad():
        m = F.embedding_bag(ids, torch.tensor(E), off, mode='mean')
        return (F.normalize(m, dim=1) @ torch.tensor(W) + torch.tensor(b)).numpy()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--measure', action='store_true')
    ap.add_argument('--init', default='teacher', choices=['teacher', 'old', 'both'])
    ap.add_argument('--epochs', type=int, default=16)
    ap.add_argument('--lam', type=float, default=1.0, help='weight of the distillation loss')
    ap.add_argument('--seed', type=int, default=0)
    ap.add_argument('--tie', type=float, default=0.0)
    ap.add_argument('--wdrop', type=float, default=0.0)
    ap.add_argument('--anchor', type=float, default=1.0)
    args = ap.parse_args()
    torch.set_num_threads(max(1, os.cpu_count() or 4))

    src = base.read_bin(base.SOURCE if os.path.exists(os.path.join(base.OUT, 'old.bin')) is False else os.path.join(base.OUT, 'old.bin'))
    unk = src.index['[UNK]']
    classes = data.CLASSES
    ci = {c: i for i, c in enumerate(classes)}
    train_set, test_set = data.build()
    tr_rows = [base.encode(t, src.index, unk) for t, _ in train_set]
    tr_y = [ci[c] for _, c in train_set]
    te_rows = [base.encode(t, src.index, unk) for t, _ in test_set]
    te_y = np.array([ci[c] for _, c in test_set])
    print(f'{len(train_set)} training phrases, {len(test_set)} held-out (unseen templates), {len(classes)} classes, dim {DIM}, init {args.init}')
    tr_t = teacher_embed([t for t, _ in train_set], 'train')

    import challenge as ch
    c_rows = [base.encode(t, src.index, unk) for t, _ in ch.CHALLENGE]
    c_y = np.array([ci[c] for _, c in ch.CHALLENGE])
    print(f'{len(c_y)} hand-written challenge phrases (in no template)')
    t0 = time.time()
    E, W, b = run(src, tr_rows, tr_y, tr_t, len(classes), args.init, args.epochs, args.lam, args.seed, eval_rows=te_rows, eval_y=te_y,
                  wdrop=args.wdrop, anchor=args.anchor, challenge=(c_rows, c_y), tie=args.tie)
    z = predict(E, W, b, te_rows)
    p = base.softmax(z)
    acc = float((p.argmax(1) == te_y).mean())
    temp = base.calibrate(z, te_y)
    sure = p.max(1) >= 0.6
    print(f'held-out accuracy {acc:.3f} (temperature {temp:.1f}); {sure.mean():.0%} answered at >=0.6, of which {float((p.argmax(1)[sure] == te_y[sure]).mean()):.3f} right  [{time.time() - t0:.0f}s]')
    per = {}
    for pred, truth in zip(p.argmax(1), te_y):
        per.setdefault(truth, [0, 0])
        per[truth][1] += 1
        per[truth][0] += int(pred == truth)
    worst = sorted(per.items(), key=lambda kv: kv[1][0] / kv[1][1])[:10]
    print('weakest:', ', '.join(f'{classes[c]} {a}/{n}' for c, (a, n) in worst))
    cz = base.softmax(predict(E, W, b, c_rows))
    print('challenge misses:')
    for (text, truth), row in zip(ch.CHALLENGE, cz):
        if classes[int(row.argmax())] != truth:
            print(f'  {text!r}: wanted {truth}, got {classes[int(row.argmax())]} ({row.max():.2f})')
    if args.measure:
        return

    print('training the final model on every template...')
    full = data.build_all()
    rows = [base.encode(t, src.index, unk) for t, _ in full]
    y = [ci[c] for _, c in full]
    tv = teacher_embed([t for t, _ in full], 'full')
    E, W, b = run(src, rows, y, tv, len(classes), args.init, args.epochs, args.lam, args.seed, wdrop=args.wdrop, anchor=args.anchor, tie=args.tie)
    W, b = W / temp, b / temp
    table, scales = base.quantise(E)
    # Check what the int8 file will actually do on the held-out phrases.
    Eq = table.astype(np.float32) * scales[:, None]
    zq = predict(Eq, W * temp, b * temp, te_rows)
    print(f'after int8: held-out accuracy {float((zq.argmax(1) == te_y).mean()):.3f} (those templates were in training now, so this only checks quantisation)')
    final = base.Model(src.tokens, scales, table, classes, W, b)
    size = base.write_bin(os.path.join(base.OUT, 'leaf-embed.bin'), final)
    print(f'wrote out/leaf-embed.bin: {size / 1e6:.2f} MB (limit {base.LIMIT_BYTES / 1e6:.0f} MB)')
    if size > base.LIMIT_BYTES:
        sys.exit('too big')


if __name__ == '__main__':
    main()

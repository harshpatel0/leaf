"""
Trains Leaf Assistant's embedding model (modules/assistant-module/.../assets/leaf-embed.bin).

The model is a table of word-piece vectors (int8, one scale per row) and a linear layer: a question's word pieces are looked up,
averaged, length-normalised, and the linear layer scores each class. This script starts from the table already in the file
(so it keeps what the table knows about words), fine-tunes the table and the layer on data.py's phrases, and writes the same
file format (version 1, readable by EmbeddingModel.kt) with the new class list.

    python train.py            # measure on held-out templates, then train on everything and write out/leaf-embed.bin
    python train.py --measure  # only measure

Pure numpy (use the venv in .venv). The tokenizer matches EmbeddingModel.kt (BERT basic tokenizer + greedy word pieces).
"""
import argparse
import os
import struct
import sys
import time
import unicodedata

import numpy as np

import data

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(HERE, '..', '..', 'modules', 'assistant-module', 'android', 'src', 'main', 'assets', 'leaf-embed.bin')
OUT = os.path.join(HERE, 'out')
LIMIT_BYTES = 15 * 1000 * 1000


# ------------------------------------------------------------------------------------------------ the file
class Model:
    def __init__(self, tokens, scales, table, classes, W, b):
        self.tokens = tokens
        self.index = {t: i for i, t in enumerate(tokens)}
        self.scales = scales
        self.table = table  # int8 (vocab, dim)
        self.classes = classes
        self.W = W  # (dim, classes)
        self.b = b

    @property
    def dim(self):
        return self.table.shape[1]


def read_bin(path):
    d = open(path, 'rb').read()
    assert d[:4] == b'LEMB'
    version, dim, vocab, n = struct.unpack('<4i', d[4:20])
    assert version == 1
    p = 20
    classes = []
    for _ in range(n):
        length = d[p]
        classes.append(d[p + 1:p + 1 + length].decode())
        p += 1 + length
    tokens = []
    for _ in range(vocab):
        length = struct.unpack('<H', d[p:p + 2])[0]
        tokens.append(d[p + 2:p + 2 + length].decode())
        p += 2 + length
    scales = np.frombuffer(d[p:p + vocab * 4], dtype='<f4').copy()
    p += vocab * 4
    table = np.frombuffer(d[p:p + vocab * dim], dtype=np.int8).reshape(vocab, dim).copy()
    p += vocab * dim
    W = np.frombuffer(d[p:p + dim * n * 4], dtype='<f4').reshape(dim, n).copy()
    p += dim * n * 4
    b = np.frombuffer(d[p:p + n * 4], dtype='<f4').copy()
    return Model(tokens, scales, table, classes, W, b)


def write_bin(path, m):
    out = bytearray(b'LEMB')
    out += struct.pack('<4i', 1, m.dim, len(m.tokens), len(m.classes))
    for c in m.classes:
        raw = c.encode()
        out += bytes([len(raw)]) + raw
    for t in m.tokens:
        raw = t.encode()
        out += struct.pack('<H', len(raw)) + raw
    out += m.scales.astype('<f4').tobytes()
    out += m.table.astype(np.int8).tobytes()
    out += m.W.astype('<f4').tobytes()
    out += m.b.astype('<f4').tobytes()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'wb').write(bytes(out))
    return len(out)


# ------------------------------------------------------------------------------------------------ tokenizer (as EmbeddingModel.kt)
def is_punct(ch):
    cp = ord(ch)
    if 33 <= cp <= 47 or 58 <= cp <= 64 or 91 <= cp <= 96 or 123 <= cp <= 126:
        return True
    return unicodedata.category(ch).startswith('P')


def basic_tokens(text):
    cleaned = []
    for ch in text:
        cp = ord(ch)
        cat = unicodedata.category(ch)
        if cp == 0 or cp == 0xFFFD or (cat in ('Cc', 'Cf') and ch not in '\t\n\r'):
            continue
        cleaned.append(' ' if ch.isspace() or cat == 'Zs' else ch)
    folded = unicodedata.normalize('NFD', ''.join(cleaned).lower())
    plain = ''.join(c for c in folded if unicodedata.category(c) != 'Mn')
    words = []
    for chunk in plain.split():
        cur = ''
        for ch in chunk:
            if is_punct(ch):
                if cur:
                    words.append(cur)
                    cur = ''
                words.append(ch)
            else:
                cur += ch
        if cur:
            words.append(cur)
    return words


def word_pieces(word, index, unk, out):
    if len(word) > 100:
        out.append(unk)
        return
    found, start = [], 0
    while start < len(word):
        end, hit = len(word), None
        while start < end:
            piece = ('##' if start > 0 else '') + word[start:end]
            if piece in index:
                hit = index[piece]
                break
            end -= 1
        if hit is None:
            out.append(unk)
            return
        found.append(hit)
        start = end
    out.extend(found)


def encode(text, index, unk):
    ids = []
    for w in basic_tokens(text):
        word_pieces(w, index, unk, ids)
    return [i for i in ids if i != unk]


# ------------------------------------------------------------------------------------------------ training
def batch_arrays(rows):
    longest = max(1, max(len(r) for r in rows))
    ids = np.zeros((len(rows), longest), dtype=np.int64)
    mask = np.zeros((len(rows), longest), dtype=np.float32)
    for i, r in enumerate(rows):
        ids[i, :len(r)] = r
        mask[i, :len(r)] = 1
    return ids, mask


def forward(E, W, b, ids, mask):
    count = np.maximum(mask.sum(1, keepdims=True), 1)
    m = (E[ids] * mask[:, :, None]).sum(1) / count
    norm = np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-8)
    v = m / norm
    return v, m, norm, count, v @ W + b


def softmax(z):
    z = z - z.max(1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(1, keepdims=True)


def train(m, rows, labels, n_cls, epochs=30, lr_head=0.01, lr_table=0.004, anchor=0.002, smooth=0.05, seed=0, log=True):
    """Fine-tunes the table (float copy of the int8 rows) and the layer; returns the float table."""
    rng = np.random.default_rng(seed)
    E = m.table.astype(np.float32) * m.scales[:, None]
    E0 = E.copy()
    W = (rng.standard_normal((m.dim, n_cls)) * 0.01).astype(np.float32)
    b = np.zeros(n_cls, dtype=np.float32)
    # Adam state
    mW, vW = np.zeros_like(W), np.zeros_like(W)
    mb, vb = np.zeros_like(b), np.zeros_like(b)
    mE, vE = np.zeros_like(E), np.zeros_like(E)
    step = 0
    order = np.arange(len(rows))
    y_all = np.array(labels)
    batch = 128
    for epoch in range(epochs):
        rng.shuffle(order)
        total, correct = 0.0, 0
        for s in range(0, len(order), batch):
            idx = order[s:s + batch]
            ids, mask = batch_arrays([rows[i] for i in idx])
            y = y_all[idx]
            v, mm, norm, count, z = forward(E, W, b, ids, mask)
            p = softmax(z)
            target = np.full_like(p, smooth / (n_cls - 1))
            target[np.arange(len(idx)), y] = 1 - smooth
            total += float(-(target * np.log(p + 1e-9)).sum(1).sum())
            correct += int((p.argmax(1) == y).sum())
            dz = (p - target) / len(idx)
            gW = v.T @ dz
            gb = dz.sum(0)
            dv = dz @ W.T
            dm = (dv - v * (dv * v).sum(1, keepdims=True)) / norm
            step += 1
            bc1, bc2 = 1 - 0.9 ** step, 1 - 0.999 ** step
            for param, g, mo, ve, lr in ((W, gW, mW, vW, lr_head), (b, gb, mb, vb, lr_head)):
                mo *= 0.9
                mo += 0.1 * g
                ve *= 0.999
                ve += 0.001 * g * g
                param -= lr * (mo / bc1) / (np.sqrt(ve / bc2) + 1e-8)
            # the table: only the rows this batch used, pulled back toward where they started
            rowsel = np.unique(ids[mask > 0])
            gE = np.zeros((len(rowsel), m.dim), dtype=np.float32)
            where = {r: i for i, r in enumerate(rowsel)}
            contrib = dm / count
            for bi in range(ids.shape[0]):
                for pos in range(ids.shape[1]):
                    if mask[bi, pos] > 0:
                        gE[where[ids[bi, pos]]] += contrib[bi]
            gE += anchor * (E[rowsel] - E0[rowsel])
            mE[rowsel] = 0.9 * mE[rowsel] + 0.1 * gE
            vE[rowsel] = 0.999 * vE[rowsel] + 0.001 * gE * gE
            E[rowsel] -= lr_table * (mE[rowsel] / bc1) / (np.sqrt(vE[rowsel] / bc2) + 1e-8)
        if log and (epoch % 5 == 4 or epoch == epochs - 1):
            print(f'  epoch {epoch + 1:>2}: loss {total / len(order):.3f}  acc {correct / len(order):.3f}', flush=True)
    return E, W, b


def evaluate(E, W, b, rows, labels, classes):
    ids, mask = batch_arrays(rows)
    out = []
    for s in range(0, len(rows), 512):
        _, _, _, _, z = forward(E, W, b, ids[s:s + 512], mask[s:s + 512])
        out.append(z)
    z = np.concatenate(out)
    return z, softmax(z)


def calibrate(z, y):
    """The temperature that gives the best log-likelihood on held-out phrases - so the probabilities mean what they say."""
    best, best_t = 1e9, 1.0
    for t in np.arange(0.5, 3.01, 0.1):
        p = softmax(z / t)
        nll = -np.log(p[np.arange(len(y)), y] + 1e-9).mean()
        if nll < best:
            best, best_t = nll, float(t)
    return best_t


def quantise(E):
    scales = np.maximum(np.abs(E).max(1), 1e-8) / 127.0
    table = np.clip(np.rint(E / scales[:, None]), -127, 127).astype(np.int8)
    return table, scales.astype(np.float32)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--measure', action='store_true')
    ap.add_argument('--epochs', type=int, default=30)
    args = ap.parse_args()

    src = read_bin(SOURCE)
    print(f'source model: {len(src.tokens)} word pieces x {src.dim}, {len(src.classes)} classes')
    unk = src.index['[UNK]']
    classes = data.CLASSES
    cls_index = {c: i for i, c in enumerate(classes)}

    train_set, test_set = data.build()
    tr_rows = [encode(t, src.index, unk) for t, _ in train_set]
    tr_y = [cls_index[c] for _, c in train_set]
    te_rows = [encode(t, src.index, unk) for t, _ in test_set]
    te_y = np.array([cls_index[c] for _, c in test_set])
    print(f'{len(train_set)} training phrases, {len(test_set)} held-out phrases from unseen templates')

    t0 = time.time()
    E, W, b = train(src, tr_rows, tr_y, len(classes), epochs=args.epochs)
    z, p = evaluate(E, W, b, te_rows, te_y, classes)
    acc = float((p.argmax(1) == te_y).mean())
    temp = calibrate(z, te_y)
    conf = p.max(1)
    sure = conf >= 0.6
    print(f'held-out accuracy {acc:.3f} (temperature {temp:.1f}); {sure.mean():.0%} answered at >=0.6 confidence, of which {float((p.argmax(1)[sure] == te_y[sure]).mean()):.3f} right  [{time.time() - t0:.0f}s]')
    per = {}
    for pred, truth in zip(p.argmax(1), te_y):
        per.setdefault(truth, [0, 0])
        per[truth][1] += 1
        per[truth][0] += int(pred == truth)
    worst = sorted(per.items(), key=lambda kv: kv[1][0] / kv[1][1])[:8]
    print('weakest classes:', ', '.join(f'{classes[c]} {a}/{n}' for c, (a, n) in worst))
    if args.measure:
        return

    print('training the final model on every template...')
    full = data.build_all()
    rows = [encode(t, src.index, unk) for t, _ in full]
    y = [cls_index[c] for _, c in full]
    E, W, b = train(src, rows, y, len(classes), epochs=args.epochs)
    # Soften by the temperature found on held-out phrases.
    W, b = W / temp, b / temp
    table, scales = quantise(E)
    final = Model(src.tokens, scales, table, classes, W, b)
    size = write_bin(os.path.join(OUT, 'leaf-embed.bin'), final)
    print(f'wrote out/leaf-embed.bin: {size / 1e6:.2f} MB (limit {LIMIT_BYTES / 1e6:.0f} MB)')
    if size > LIMIT_BYTES:
        sys.exit('too big')


if __name__ == '__main__':
    main()

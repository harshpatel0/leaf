import numpy as np, train, data
old = train.read_bin('out/old.bin'); new = train.read_bin('out/leaf-embed.bin')
shared = [c for c in old.classes if c in data.CLASSES]
def clf(m, texts):
    unk = m.index['[UNK]']; E = m.table.astype(np.float32) * m.scales[:, None]
    ids, mask = train.batch_arrays([train.encode(t, m.index, unk) for t in texts])
    _, _, _, _, z = train.forward(E, m.W, m.b, ids, mask)
    return train.softmax(z)
# Phrases from the templates (including ones the NEW model trained on: so also a fresh set from a new seed with new slot draws).
import random
rng = random.Random(2026)
rows = []
for cls in shared:
    for t in data.T[cls]:
        for _ in range(3): rows.append((data.noisy(data.fill(t, rng), rng), cls))
texts = [t for t, _ in rows]; y = [c for _, c in rows]
po, pn = clf(old, texts), clf(new, texts)
for name, p, m in (('old', po, old), ('new', pn, new)):
    pred = [m.classes[i] for i in p.argmax(1)]
    acc = np.mean([a == b for a, b in zip(pred, y)])
    sure = p.max(1) >= 0.6
    right = np.mean([a == b for a, b, s in zip(pred, y, sure) if s])
    print(f'{name}: accuracy {acc:.3f} on {len(y)} phrases; {sure.mean():.0%} confident, of those {right:.3f} right')
# held-out only: the new model never saw these templates; the old model never saw any of this data
tr, te = data.build()
te = [(t, c) for t, c in te if c in shared]
tt = [t for t, _ in te]; ty = [c for _, c in te]
print(len(te), 'held-out phrases (shared classes) - new model hadn\'t seen their templates')
for name, m in (('old', old), ('new(final, saw them)', new)):
    p = clf(m, tt); pred = [m.classes[i] for i in p.argmax(1)]
    print(name, round(float(np.mean([a == b for a, b in zip(pred, ty)])), 3))

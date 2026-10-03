import numpy as np, train, data
src = train.read_bin(train.SOURCE); unk = src.index['[UNK]']
classes = data.CLASSES; ci = {c: i for i, c in enumerate(classes)}
tr, te = data.build()
E, W, b = train.train(src, [train.encode(t, src.index, unk) for t, _ in tr], [ci[c] for _, c in tr], len(classes), epochs=30, log=False)
z, p = train.evaluate(E, W, b, [train.encode(t, src.index, unk) for t, _ in te], None, classes)
seen = set()
for (t, c), pr in zip(te, p):
    k = (c, classes[pr.argmax()])
    if pr.argmax() != ci[c] and k not in seen:
        seen.add(k); print(f'{c:>16} -> {classes[pr.argmax()]:<16} {pr.max():.2f}  {t}')

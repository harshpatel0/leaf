import numpy as np, train, data
src = train.read_bin(train.SOURCE); unk = src.index['[UNK]']
classes = data.CLASSES; ci = {c: i for i, c in enumerate(classes)}
tr, te = data.build()
R = [train.encode(t, src.index, unk) for t, _ in tr]; Y = [ci[c] for _, c in tr]
TR = [train.encode(t, src.index, unk) for t, _ in te]; TY = np.array([ci[c] for _, c in te])
for lh, lt, an in [(0.02, 0.004, 0.002), (0.02, 0.01, 0.002), (0.02, 0.002, 0.002), (0.03, 0.004, 0.0), (0.02, 0.004, 0.01), (0.01, 0.004, 0.002)]:
    E, W, b = train.train(src, R, Y, len(classes), epochs=30, lr_head=lh, lr_table=lt, anchor=an, log=False)
    z, p = train.evaluate(E, W, b, TR, TY, classes)
    print(lh, lt, an, 'acc', round(float((p.argmax(1) == TY).mean()), 3), flush=True)

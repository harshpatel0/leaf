import sys, numpy as np, train
m = train.read_bin('out/leaf-embed.bin'); unk = m.index['[UNK]']
E = m.table.astype(np.float32) * m.scales[:, None]
qs = sys.argv[1:] or ['remind me to call mum at 5pm', 'pause the music', 'what is the weather in perth', 'turn off compact cards', 'how is tesla doing', 'did the dockers win', 'what is on today', 'add milk to my shopping list', 'videos about sourdough', 'who was ada lovelace', 'when is my next train from claremont', 'hello', 'write me a poem', 'collapse all cards', 'pin the weather card', 'what episode of severance am i on']
for q in qs:
    ids, mask = train.batch_arrays([train.encode(q, m.index, unk)])
    _, _, _, _, z = train.forward(E, m.W, m.b, ids, mask)
    p = train.softmax(z)[0]; top = p.argsort()[::-1][:3]
    print(f'{q:<46}', ' | '.join(f'{m.classes[i]} {p[i]:.2f}' for i in top))

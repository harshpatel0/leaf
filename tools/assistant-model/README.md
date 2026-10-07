# Leaf Assistant embedding model - training

`leaf-embed.bin` (modules/assistant-module/android/src/main/assets) is a table of word-piece vectors plus a linear layer (format v1,
read by EmbeddingModel.kt, which takes any dimension). It is trained here, in a gitignored venv.

    python -m venv .venv
    .venv/Scripts/python.exe -m pip install numpy torch transformers      # torch: --index-url https://download.pytorch.org/whl/cpu
    .venv/Scripts/python.exe distill.py --measure --init teacher --epochs 12 --lam 8 --wdrop 0.2 --anchor 3   # held-out + hand-written challenge scores, and the misses
    .venv/Scripts/python.exe distill.py --init teacher --epochs 14 --lam 8 --wdrop 0.2 --anchor 3             # train on everything, write out/leaf-embed.bin
    cp out/leaf-embed.bin ../../modules/assistant-module/android/src/main/assets/
    .venv/Scripts/python.exe try.py "turn off compact cards"   # what the written file thinks

- `distill.py` (current): distils a sentence-embedding teacher (all-MiniLM-L6-v2, downloaded to `hf/`, embeddings cached in `cache/`) into the
  static table - rows start as the teacher's embedding of each word piece, and a cosine loss pulls each phrase's averaged row toward the
  teacher's vector - while training the classes. Width is `DIM` (480): 29,528 pieces x 480 int8 = the file lands at ~14.6 MB, under the 15 MB limit.
- `train.py`: the older numpy-only trainer (256 wide, ~8 MB). `distill.py` reuses its file reader/writer and tokenizer.
- `data.py` + `data_more.py` + `data_v3/4/5.py`: the classes and their phrase templates (~3,700 templates, 50 classes). To teach it something, add
  templates (and, for a new class, add it to `CLASSES`, and a handler in `src/assistant/answer.ts` - see `fromModel` / `TOPIC_CLASS` / `MODEL_ACTIONS`).
- `challenge.py`: ~170 hand-written phrasings that are in no template. The honest score; add real phrasings that fail to it.
- Last measured (2026-10-07): 90.8% on held-out templates, 90.6% on the challenge set (the old 256-wide model: 86% on its own held-out templates).
  What still fails is mostly rare words ("brolly", "quasar", "scribble"): a static average of word pieces can't know them.
- A rebuild is needed for a new file to ship.

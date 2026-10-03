# Leaf Assistant embedding model - training

`leaf-embed.bin` (modules/assistant-module/android/src/main/assets) is a table of word-piece vectors plus a linear layer. It is
trained here, with numpy only, in a venv:

    python -m venv .venv
    .venv/Scripts/python.exe -m pip install numpy
    .venv/Scripts/python.exe train.py --measure     # accuracy on phrasings (templates) it has never seen
    .venv/Scripts/python.exe train.py               # train on everything, write out/leaf-embed.bin
    cp out/leaf-embed.bin ../../modules/assistant-module/android/src/main/assets/
    .venv/Scripts/python.exe try.py "turn off compact cards"   # what the written file thinks

- `data.py` + `data_more.py`: the classes and their phrase templates. To teach it something, add templates (and, for a new class,
  a handler in `src/assistant/answer.ts` - see `fromModel`). The class order is `data.CLASSES`.
- The table starts from the one already in the file; `train.py` fine-tunes it (kept near where it started) and the layer.
- Size limit 15 MB (currently ~8 MB). A rebuild is needed for a new file to ship.
- Last measured: 86% on unseen templates (77% before the extra phrases).

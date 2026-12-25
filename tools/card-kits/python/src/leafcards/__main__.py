"""python -m leafcards sam: makes an access key for Sam."""

import sys

from leafcards import make_key

if len(sys.argv) != 2:
    sys.exit("Say who it's for: python -m leafcards sam")
print(make_key(sys.argv[1]))

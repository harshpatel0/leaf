# Card tests

Tests for external cards: the format, Leaf's half, the three kits, the examples, and the samples in the docs.

```bash
bun run test
```

With only Bun, the tests for the Python and Kotlin kits are skipped, and the summary counts them. To run everything:

**Python** needs two packages, for access keys and one README sample:

```bash
python3 -m venv tools/card-tests/.venv
tools/card-tests/.venv/bin/pip install -r tools/card-tests/requirements.txt
```

The kit itself is used straight from `tools/card-kits/python/src`, so there's nothing to install again after a change. `LEAF_PYTHON` picks another Python.

**Kotlin** uses the compiler inside Gradle, once an Android build has downloaded it. Set `JAVA_HOME` (JDK 17 or newer), `ANDROID_HOME`, and `GRADLE_USER_HOME` if it isn't `~/.gradle`. These take most of the time.

## What's where

| File | Tests |
|---|---|
| `format.test.ts` | Reading answers: good, wrong and hostile |
| `address.test.ts` | Which addresses are allowed |
| `phrases.test.ts` | Leaf Assistant's matching |
| `leaf.test.ts` | When cards are asked for, taps, pages, lists, settings and CardKit versions |
| `keys.test.ts` | Access keys, between Leaf and each server kit |
| `kits.test.ts` | One card, written in all three languages, that has to come out the same |
| `examples.test.ts` | The example server, News and the example app |
| `docs.test.ts` | Samples and links in the docs |
| `cards/` | That one card, in each language |
| `android/` | Small stand-ins for the parts of Android the Kotlin kit uses, so it runs without a phone |
| `fakes.ts`, `helpers.ts` | Stand-ins for the rest of Leaf, and what the tests share |

## When you change something

- **A new part, setting or address:** add it to all three files in `cards/`, and what's expected to `kits.test.ts`. That's what catches a kit that was forgotten.
- **A bug:** write the test that shows it first.

## What they can't tell you

- How anything looks or feels: nothing is drawn. Try cards on a phone too.
- Anything that needs Android itself: SecureStore, trusting apps, and calling a real provider. The stand-ins aren't Android, and its JSON has small differences of its own.
- `expo-crypto` is replaced by the same encryption from Bun, so the phone's own isn't tested here.
- Whether News can still read real news sites, as no test uses the internet.

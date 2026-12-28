# Card pack examples

The format is in [docs/CARD_PACKS.md](../../docs/CARD_PACKS.md).

| | What it shows |
|---|---|
| [bin-day.xml](bin-day.xml) | One XML file: no code, nothing to allow |
| [weather/](weather/) | A zip with code and the internet permission |
| [probe/](probe/) | For checking the sandbox on a phone: what code can reach, a loop, and using too much memory |

To add one of the folders, zip what's in it and choose the zip in Settings → Cards & data → Card packs:

```bash
cd tools/card-packs/weather && zip -r ../weather.zip .
```

## Checking the sandbox

Add the probe, run its code, and add its card to Root. Every line under "What code can reach" should say "no". Tap **Loop forever** and **Use all the memory**: each should fail within a few seconds, and the card should carry on afterwards.

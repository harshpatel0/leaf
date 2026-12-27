# Contributing

Bug reports and small fixes are welcome. For anything bigger, open an issue first, so you don't spend time on something that won't fit.

## Before you start

- [README.md](README.md) says how to build.
- [docs/README.md](docs/README.md) says which doc to read before changing what.
- [docs/TERMINOLOGY.md](docs/TERMINOLOGY.md) has the names used for screens.

## Before you send it

```bash
bun run typecheck
bun run lint
bun run test                            # cards, releases and links
(cd desktop && bun run typecheck)       # if you touched desktop/, src/ui or a card
(cd desktop && cargo test)              # if you touched Rust
```

GitHub runs the same checks on every pull request.

Say what you tried it on, and what you didn't.

- Words in the app are plain and short, in Australian spelling.
- Anything by someone else needs a line in `src/consts/credits.ts`, and in [THIRD_PARTY.md](THIRD_PARTY.md) if it's in the repo.
- Use made-up data in examples, tests and screenshots: no real addresses, messages or keys.
- Don't make Leaf ask outside services for more than it needs, and add new ones to [PRIVACY.md](docs/PRIVACY.md).

## Licence

What you send comes under the same terms as the rest of Leaf: [version 3 of the GPL](LICENSE), with [the added terms](ADDITIONAL_TERMS.md). Changes to the card kits and example cards come under the [MIT licence](tools/card-kits/LICENSE), as they do. There's nothing to sign, and what you wrote stays yours.

# PhiBot WebUI

![Coding with Cursor](https://cwab.nuclearrockstone.xyz/api/badge?name=Cursor&line1=Built+together+with&theme=dark)
![Coding with Claude](https://cwab.nuclearrockstone.xyz/api/badge?name=Claude&line1=Co-engineered+with&theme=dark)

> This is part of the "PhiBot" project, in the "Main" scope
> Which means we will try our best to keep this working

Renders b30/hisb30/Player Info/x30/fc30/ct30/song cards (plus Phira and Phira Community cards) in web
Uses [Takumi](https://takumi.kane.tw/) as renderer!

Cloud saving feature from [PhigrosLibrary](https://github.com/7aGiven/PhigrosLibrary)
Artwork and idea from [phi-plugin](https://github.com/Catrong/phi-plugin)

## Development

You need Node 26 and pnpm.

1. Run `pnpm install`.
2. Copy `.env.example` to `.env.local` and fill it in.
3. Run `pnpm dev` to start the app. It needs the Cloudflare values from `.env.local`. To work without them, run `pnpm dev:local`, which uses an in-memory store seeded from a save file you supply: point `PHI_LOCAL_SAVE` at it, since the default `data/raw-save.json` is not in the repository. For signed-in local pages, mint a session cookie with `node --env-file=.env.local --import tsx scripts/dev-session.ts [uid]`.

Run `pnpm verify` to run the typecheck, the linter and the tests, and `pnpm test:coverage` to see test coverage. `pnpm lint` runs the linter alone and `pnpm fmt` formats the code. Pushes to `main` and pull requests run the same three checks on GitHub Actions (`.github/workflows/ci.yml`).

To render a card offline, run `pnpm render-card <kind> [out.jpg]`, where the kind is `b30`, `x30`, `fc30`, `ct30`, `hisb30`, `info` or `song`. It needs a save file too: set `SAVE` to its path, and point `PHI_LOCAL_ASSETS` / `PHI_ILL` at local artwork (default `../discord-bot/phi-assets`) or run `node --env-file=.env.local --import tsx scripts/render-card-local.ts <kind> [out.jpg]` to fetch live catalog/jackets from R2.

This project is licensed under the [GNU General Public License v3.0](LICENSE).

# phi-assets

Classic card templates (`html/**/*.art`), their 3 runtime-read classic stylesheets
(`html/common/common.css`, `html/b19/b19.css`, `html/update/update.css`), fonts
(`html/common/font/`), plus a bundled fallback copy of 7 of the 8 song catalog
files (`info/`; `avatars.json` is R2-only). The templates started as phi-plugin's
`resources/` (GPL-3.0, see [LICENSE](LICENSE)) and are maintained here now;
nothing is synced from upstream.

Jackets, avatars, rank icons and the live catalog come from R2 (with live
`info.csv` difficulty overlays from KV), written by ill-sync and phi-unpackd.
`info/` is only the fallback when R2 is unreachable.

`pnpm codegen` compiles `phi-assets/html/**/*.art` and the 15 modern card
stylesheets in `src/phi/css/*.css`; `pnpm dev`, `dev:local`, `build`,
`render-card`, `typecheck` and `test` already run it automatically. Classic
stylesheets under `phi-assets/html/` are read at runtime and do not need codegen.

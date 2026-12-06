<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Repo Rules & Non-Obvious Constraints

- **Verify with pnpm**: Always use `pnpm` (never `npm`/`yarn`). Run `pnpm verify` (codegen, typecheck, Biome lint, and all static guard tests: comment-free source, no emoji, `LocaleLink`, `FRESH_KINDS`, `route-access` + CSRF `authed(..., request)`, `trace-config`, `import-boundary`, `sitemap-entries`, and `r2-registry`).
- **Cloudflare KV read-after-write lag (~60 s)**: Never assume read-after-write consistency across serverless requests. Classify every new KV record kind in `src/server/kv.ts`: put per-user / mutating state written by one request and read by the next in `FRESH_KINDS` (not `LAGGING_KINDS`) so `freshHooks` writes a fresh copy and emits the signed `phi-fresh` pointer cookie; never mint a pointer before its copy exists.
- **Next.js bundle layers & root layout**: Server modules compile per bundle layer (route/page/proxy), so errors crossing `globalThis.__phiDataHost` (`TapApiError`, `PhigrosCloudError`) fail `instanceof`; recognize them by name (`isTapApiError`, `isPhigrosCloudError`). Wrap any redirecting server action inside root layout chrome with `isRedirectSignal` (`src/lib/redirect-signal.ts`) so the layout does not remount.
- **Cross-repo contracts**:
  - `../discord-bot` shares the `phi-web-cache` bucket, KV records (preserve unknown fields on read-modify-write), and `RENDER_VERSION` (`src/server/card-image-cache.ts`). Keep card rendering in sync with the bot; deploy site and bot together when `RENDER_VERSION` changes.
  - `../cards-worker` (`img.phibot.dev`) shares the signed card-link token format (`src/server/card-path.ts`).
  - `scripts/r2-registry.json` is the single source of truth for R2 prefixes, writers, Cache Rules, and CORS.
- **Takumi CSS**: Takumi silently ignores `!important` on several properties (`background-color`, `border`, `padding`, `overflow`, `gap`); prove card CSS changes or removals with renders (`scripts/render-card-local.ts`), not cascade assumptions.
- **New features & pages**: Static public pages export `export const dynamic = "error"`, use `pageMetadata` (never put `alternates.canonical` in root layout), and register in `OG_PAGES` (`src/lib/og.ts`) and Cmd+K search (`src/lib/feature-index.ts`, en/zh/ja). Finish user-visible batches with a What's new entry (`src/lib/changelog.ts` + `src/lib/changelog-sections.ts`, en/zh/ja; reuse today's release if one exists and bump the `.N` suffix).
- **No vendored code & cost discipline**: Write our own implementations instead of copying external/skill code. State cost and latency before proposing any new service, store, or per-page request, and offer a no-cost option first.
- **Local preview**: Never kill a running dev server; run a second server from an APFS clone (`cp -cR`) and mint local signed-in cookies via `scripts/dev-session.ts`.

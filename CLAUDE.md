# vir-obsidian — Claude context

Obsidian plugin for **vir** (`@djolex999/vir-cli`). MIT. Separate repo from `vir`.

## Non-negotiable architecture (do not relitigate)
1. CLI is the only contract. Shell to `vir` via child_process.spawn + parse JSON. No HTTP, no DB reads, no shared package.
2. Vault read via Obsidian Vault/metadataCache API. The Search panel (sidebar tab + modal) lists and filters titles from the cache; only Enter calls vir. Search (on Enter) and Related are the only `vir query` callers.
3. Three wire shapes: `VirQueryResult[]`, `VirDoctorResult`, and the `vir review --json` shapes (`VirReviewQueue`, `VirReviewActionResult`). Review is the only write path, and it goes through the CLI. (see src/types.ts)
4. Disposal hygiene is marketplace-critical: intervals via registerInterval, events via registerEvent, DOM via registerDomEvent. No manual onunload cleanup.
5. vir's result order is authoritative (MMR-diversified). Preserve `vir query` order — never re-sort by score. Score is informational only.
6. Low `confidence` (default < 0.7) dims a row, never hides it, and `score` does neither. Wire confidence 0 means "unscored" (captures, meetings, insights), not "worst". Changed in 0.4.0: hiding dropped about a third of results.
7. isDesktopOnly: true. Mobile -> placeholder view only, no spawns/intervals.

## Category parity with the CLI
The CLI owns the category set; the plugin hand-mirrors it (no shared package — currently aligned through `capture`, vir-cli 0.42). Supported: `pattern` `gotcha` `decision` `tool` `article` `topic` `pdf` `insight` `meeting` `capture`. Adding a new category the CLI emits is a multi-step sweep, not one line:
1. `src/types.ts` `VirCategory` union + `src/lib/frontmatter.ts` `VIR_CATEGORIES`/`isVirCategory`.
2. `src/lib/format.ts` `categoryColor` — a distinct, non-muted color.
3. `extractVirMeta` — **source-typed notes (`TYPED`: topic/article/pdf/insight/meeting/capture) classify by their `type` discriminator, NOT `category`** (their `category` is absent or a sub-taxonomy like `paper`/`concept`). Add the `type → category` mapping or the note is dropped from the Search list.
4. Date: source notes have no `date:` — fall back through `updated`/`created`/`distilled_at`, or the dateless note sinks below the `recentCount` slice.
5. Title: the wire carries no title field; read `source_title`/`title`/`topic` from frontmatter (`titleFromFrontmatter`) so it isn't a filename slug.
Verify the whole consumer path (classify → date-sort/slice → title), not just the union — see `tasks/lessons.md` 2026-06-26.

## Pure logic lives in src/lib/ (vitest-tested). UI verified manually in a sandbox vault.
## Binary resolution goes through an *interactive* login shell (`-i -l -c`) so nvm/asdf init in ~/.zshrc resolves; spawning vir prepends `dirname(binaryPath)` to PATH so its node shebang finds node.

## Commands
- `npm run dev` — esbuild watch
- `npm run build` — tsc type-check + minified production bundle to main.js
- `npm test` — vitest (logic layer only)
- `npm version <x>` — sync manifest.json + versions.json + package.json

## Release & submission
- Release tags MUST equal manifest.json version exactly — **no `v` prefix** (`0.1.0`, not `v0.1.0`). The GH Actions trigger uses digit-first globs (`[0-9]+.[0-9]+.[0-9]+`) so `v*` never matches; the trigger is read from the *tagged commit*.
- Cut releases by **pushing a bare-semver tag** (`git tag 0.1.3 && git push origin 0.1.3`) and letting `release.yml` do `npm ci` → `npm run build` → `gh release create` with `main.js`+`manifest.json`+`styles.css`. Do **NOT** also run `gh release create` locally — it pre-creates the release and the tag-push workflow then fails with "release already exists" (0.1.2 hit this). One mechanism only. Because the action runs `npm ci`, **commit `package-lock.json`** on every version bump or the build step fails on a lockfile mismatch.
- **Before pushing a release tag, verify the release PR is MERGED** (`gh pr view <n> --json state`), `git pull` main, and check `manifest.json` on main has the new version. The tag builds whatever commit it points at; tagging an unmerged PR's main published a bad 0.3.1 (tag + run + draft release then had to be deleted).
- README images load from GitHub `HEAD`, so a screenshot change goes live on merge with no release. Public screenshots come from a synthetic vault (made-up vir notes), never the real vault.
- `minAppVersion` floor follows the highest `@since` of any Obsidian API used (read from `node_modules/obsidian/obsidian.d.ts`); `obsidianmd/no-unsupported-api` enforces it. As of 0.1.3 it's **1.7.2** (`workspace.revealLeaf`'s `Promise<void>` signature).
- Submit to the marketplace via the **community.obsidian.md portal** (not the deprecated obsidianmd/obsidian-releases PR + community-plugins.json flow). Already listed → new releases auto-detect; never re-submit.
- Plugin `name` and manifest `description` must NOT contain the word "Obsidian".
- Details + gotchas: `docs/lessons.md` and `tasks/lessons.md`.

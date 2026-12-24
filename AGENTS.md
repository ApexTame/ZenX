# ZenX

ZenX extends Kick with custom chat, emotes, moderation, player controls, and configurable modules. It uses TypeScript, React, SCSS, and Vite and ships Manifest V3 addons for Chromium and Firefox.

## Product priorities

- **Fit Kick.** Use Kick's React-owned hosts and native player interfaces. Preserve playback, audio, chat, and navigation unless the task changes them.
- **Keep startup fast.** Defer unopened settings and unrelated work. Avoid repeated page scans, renders, requests, and continuously repainting animations. Measure performance before claiming gains.
- **Support both browsers.** Account for Chromium and Firefox differences in extension APIs, messaging, background work, and media.
- **Respect saved state.** Preserve settings, moderation rules, and history. Reuse persistence and handle schema or setting-ID changes deliberately.

Find the cause, make the smallest correct change, and remove complexity that no longer serves it. Follow the maintainer's scope and explain real constraints.

## Common traps

- **Wrong checkout or addon.** Before editing, read applicable `AGENTS.md` or `Agent.md` files and confirm the absolute checkout path, branch, working changes, and worktree list. Before browser testing, confirm the loaded addon comes from that checkout.
- **Shared dev state.** Use [parallel-work](.agents/skills/parallel-work/SKILL.md) for feature worktrees or delegation. Keep dependencies per checkout and stop only identified processes you own. Restore temporary browser settings, remove probes, and close owned sessions.
- **Late or replaced hosts.** Kick can attach the player after its controls render. Retry through the React helpers when dependencies become ready, and release ownership on navigation or replacement. Keep each host's data, geometry, and interactions scoped to that host.
- **Incomplete cleanup.** Release timers, listeners, observers, requests, animation frames, and native patches. Isolate failures so the remaining integrations can still update and dispose.

## Cover the affected paths

- **Browsers:** Chromium/Helium and Firefox.
- **Surfaces:** Live, VOD, clips, offline channels, theatre/fullscreen, pop-out chat, embeds, and creator dashboard.
- **Lifecycle:** Initial load, late readiness, SPA navigation, disable/re-enable, host replacement, and background or restored tabs.
- **State:** Saved and default values, allowed channels, and multiple player or chat hosts.

Exercise the cases that apply and name the browsers and surfaces you actually checked.

## Development and verification

| Task | Command or location |
| --- | --- |
| Install dependencies | `npm ci --include=optional` with a separate `node_modules` per checkout. |
| Watch Chromium and Firefox | `npm run dev` serves both browsers on `5173` and generates `dist/chrome-mv3-dev` and `dist/firefox-mv3-dev`. |
| Check source changes | `npm run check` runs TypeScript, ESLint, and Sass validation. |
| Release | Date the `# unrelease` changelog heading and stage it, run `npm version patch --force -m "chore(release): Bump ZenX to %s"`, then `npm run package` and `git push --follow-tags`. |

- Reuse this checkout's running dev server. Start it only when generation is needed and port 5173 is available. Wait for generation, and explain which entry point or manifest change requires an addon reload.
- Fix source check failures and recheck. For lint errors, use `npx eslint <changed-directory> --fix`. Keep `npm run build` and other production builds out of agent sessions, except `npm run package` for a requested release. Use controlled checks without adding test files or a runner.
- Release only when asked. `--force` lets the version commit include the staged changelog, so commit or set aside everything else first. Hand over the ZIPs in `release/` for the store uploads. Building them locally is faster than downloading them from the GitHub release, which the pushed `v*` tag creates for everyone else (`.github/workflows/release.yml`).
- Verify the integrated candidate with focused checks. For browser work, use [browser-skill](.agents/skills/browser-skill/SKILL.md) for Chromium/Helium and [test-zenx-firefox](.agents/skills/test-zenx-firefox/SKILL.md) for Firefox. For authorized live chat tests, confirm the user's Kick channel and send only essential, clearly marked test messages there. Use other streams for reading or playback.
- For performance or UX work, use [performance](.agents/skills/performance/SKILL.md) and its four review guides. The gate requires separate, evidence-backed scores of at least 8/10 for performance and UX. Mark missing validation as unverified.
- Run `git diff --check` before handoff and review links for doc-only edits. Distinguish controlled checks from live results. Report gaps in browser coverage, ad delivery, audible sync, or intermittent behavior where relevant.

## Runtime ownership

| Runtime | Responsibility |
| --- | --- |
| Kick page | `src/modules/main.ts` enters through `src/app/site`. This context owns access to Kick's React and IVS player. |
| Content script | `src/content/content.ts` injects the page app (from the Vite dev server in dev, or bundled `site.js` + `assets/style.css` in prod) and performs a one-time restore of v1.0.2 `chrome.storage.local` settings into page IndexedDB. |
| Background | `src/background/background.ts` handles dev HMR extension reloads. Chromium uses a service worker and Firefox uses background scripts. Avoid page DOM and assumptions about memory surviving restart. |
| IVS worker | Kick's media worker. Serialized helpers must carry their runtime dependencies. |
| Modules | `src/modules` owns feature definitions, settings, views, effects, and cleanup. Use the existing registry and runner. |

Validate boundary data and reuse storage and persistence helpers. Limit permissions and exposed resources to the feature's needs.

Find native helpers in `src/composables` and `src/lib/Kick`, and app state and persistence in `src/store` and `src/db`.

## Code conventions

- **Types and state.** Type interfaces, validate `unknown`, and use inference for locals. Avoid `any`, broad casts, and `void` prefixes on unawaited calls. Keep updaters pure. Keep navigation, subscriptions, persistence, and cleanup with their owner. Write through handlers or existing persistence hooks.
- **UI ownership.** Keep shared controls in `src/UI`, settings inputs and their hooks in `src/app/settings/components/inputs`, and feature views in their module's `components` folder. Keep chat and settings views with their apps. Import shared controls directly and reuse their behavior and editor layouts.
- **Composition.** Use small views with explicit props and children. Extract repeated UI into focused components. Avoid generic UI schemas, pass-through hooks, and trivial wrappers.
- **Native integration.** Discover and mount through Kick's React helpers when a React-owned host exists. Native-only behavior needs cleanup. Preserve compiler exclusions for Kick-rendered views and icons, and keep ZenX hooks out of them.
- **Controls and styles.** Preserve slider preview/commit behavior and refs or animation frames for dragging and volume. Keep shared SCSS in `src/assets/Scss/ui`, tokens in `src/assets/Scss/_tokens.scss`, and feature styles with their owners. Preserve classes and appearance in code-only refactors. Reuse existing icon sources and retain license comments.
- **Theming.** Use the shared [ZenX tokens](src/assets/Scss/_tokens.scss) for colors, borders, and radii in new UI. Inside an existing surface, use the inherited `--zenx-*` tokens directly. For standalone surfaces, use [shared surface styles](src/assets/Scss/theme/_surfaces.scss) on the outer container so it follows UI Transparency. Use `@include surfaces.panel;` for floating windows and dialogs, and `@include surfaces.popover;` for menus and lightweight overlays.
- **Restricted elements.** Keep new markup free of `header`, `section`, `article`, `nav`, `aside`, `footer`, `strong`, `small`, `figure`, and `figcaption`. Keep native Kick hosts with these tags discoverable.

## Delivery

- Document durable decisions and surprising constraints. Update stale guidance in place. Use comments for constraints and browser quirks. Remove code made obsolete by the change. Keep scratch files and probes outside tracked source, and credentials and private data out of logs and commits.
- Commit, merge, push, or open a PR within the task's authorization. Use [commit](.agents/skills/commit/SKILL.md) for commit messages and preserve unrelated work. Remove worktrees or branches only when requested and after confirming they are clean and fully merged.
- Add concise user-facing changelog entries when requested. Use `Added:`, `Improved:`, or `Fixed:`. In the handoff, explain the change, its benefit, what you checked, and any remaining limits.

# ZenX

ZenX is a Kick extension built with TypeScript, React, SCSS, and Vite. It adds custom chat, emotes, moderation tools, player controls, and configurable modules. We ship Manifest V3 builds for Chromium and Firefox.

## What matters

### 1. Feel native

Features should fit Kick's behavior and visual language. Use its React-owned hosts and native player interfaces. Preserve playback, audio, chat, and navigation behavior unless changing them is the task.

### 2. Stay fast

Opening a stream should not wait for unopened settings or unrelated feature work. Avoid repeated whole-page scans, unnecessary renders, duplicate requests, and continuously repainting animations. Measure before claiming a speed improvement; separate controlled checks from real browser results.

For performance or user-experience work, use the [performance skill](.agents/skills/performance/SKILL.md) and all four distinct review guides it contains. Completion requires separate, evidence-backed performance and user-experience scores of at least 8/10 under its quality gate. Report missing validation as unverified rather than assigning a passing score.

### 3. Support both browsers

Consider Chromium and Firefox when changing background work, extension APIs, messages, and media behavior. A passing Helium check does not establish Firefox compatibility.

### 4. Respect existing state

Keep saved settings, moderation rules, and history working across updates. Use the existing persistence flow and make schema or setting-ID changes deliberately. Browser profiles, installed addons, and development watchers may be shared with other tasks.

## Working here

Read the applicable `AGENTS.md` or `Agent.md` before editing. Confirm the absolute checkout path, branch, working changes, and worktree list; the selected folder can be stale.

Find the cause before adding machinery. Keep a small fix small, remove complexity when it stops earning its place, and preserve established behavior during refactors. Follow the maintainer's explicit scope and existing authorization. Explain real conflicts instead of inventing approval steps.

For feature worktrees or delegated work, follow [parallel-work](.agents/skills/parallel-work/SKILL.md). Keep dependencies separate and preserve other tasks' edits, processes, and sessions. Use other skills when they help the actual task.

## Runtime boundaries

- **Kick page:** the page application, custom chat, modules, and access to Kick's React and IVS player. `src/modules/main.ts` enters through `src/app/site`.
- **Content script:** extension-side injection and the page-to-extension bridge. Page globals and extension APIs belong to different execution contexts.
- **Background:** extension settings persistence and cross-tab messages. Chromium uses a service worker; Firefox uses background scripts. Do not assume a page DOM or permanent in-memory state.
- **IVS worker:** Kick's media worker, distinct from the extension background runtime. Serialized helpers must carry their runtime dependencies with them.
- **Module:** a feature definition with settings and an effect/cleanup lifecycle. Use the existing registry and runner instead of a second startup system.

Validate data crossing these boundaries. Reuse the message helpers and persistence code, including string serialization for Firefox page/content events. Keep permissions and exposed extension resources limited to what the feature needs.

## Common ways to break the project

1. **Using the wrong build.** Check which checkout and development folder the installed addon uses. A watcher in another checkout does not generate your changes. Avoid duplicate watchers and broad process kills; stop only identified processes you own.
2. **Assuming the first render is ready.** Kick can create, replace, or detach a player after its controls appear. Use the React helpers, recover when native dependencies become available, and release old ownership on navigation or replacement.
3. **Letting one failure break cleanup.** A released getter or failed feature must not prevent other integrations from updating or disposing. Release timers, listeners, observers, requests, animation frames, and native patches.
4. **Changing shared test state.** Worktrees do not isolate browser preferences or installed addons. Restore temporary settings, remove probes, close owned sessions, and keep credentials and private data out of logs and commits.

## Cover the relevant paths

Before calling a behavior change complete, identify which cases it affects:

- **Browsers:** Chromium/Helium and Firefox. State what was actually verified.
- **Surfaces:** live streams, VODs, clips, offline channels, theatre/fullscreen, pop-out chat, embeds, and the creator dashboard where applicable.
- **Lifecycle:** initial load, late readiness, SPA navigation, enable/disable/re-enable, player replacement, background tabs, and restored tabs.
- **State:** existing saved values, unset/default values, allowed channels, and multiple player/chat hosts when supported.

Exercise the cases connected to the change. Use each matched host for its own data, geometry, and interactions; a document-wide first match can attach one player's controls to another.

## Development and verification

| Command | Purpose |
| --- | --- |
| `npm ci --include=optional` | Install this checkout's dependencies. Never share `node_modules` through junctions or symlinks. |
| `npm run dev` | Generate and watch the Chromium development addon. |
| `npm run dev:firefox` | Generate and watch the Firefox development addon. |
| `npm run check` | Run TypeScript, ESLint, and Sass validation. |

- Do not run `npm run build` inside agent sessions or use production builds as validation.
- Start a watcher only when generation is needed and this checkout/browser target has no watcher. The dev endpoints use ports 5173 for Chromium and 5174 for Firefox; avoid collisions between worktrees.
- Test `dist/chrome-mv3-dev` or `dist/firefox-mv3-dev`. Confirm the loaded addon path. Wait for generation before requesting an extension reload and explain which entry-point or manifest change requires it.
- Run `npm run check` for source changes and fix failures. Use `npx eslint [changed directory] --fix` for lint errors, then recheck.
- Do not add test files or a test runner. Use meaningful controlled checks and browser verification, rather than checks that only repeat the implementation.
- Use [browser-skill](.agents/skills/browser-skill/SKILL.md) for Helium/Chromium and [test-zenx-firefox](.agents/skills/test-zenx-firefox/SKILL.md) for Firefox. Coordinate shared resources and check the integrated candidate.
- Only send chat messages needed for a test to `https://kick.com/apex-tame`. Confirm the channel first and keep clearly marked test messages to a minimum. Other streams are for read-only or playback testing.
- Documentation-only changes need a diff/link review, not a browser session. Run `git diff --check` before handing off.
- Report unavailable checks plainly. Fixtures, screenshots, and compilation do not prove real ad blocking, heard-audio sync, or an intermittent loading fix.

## Code style

- Use clear TypeScript types at interfaces and validate `unknown` input. Prefer useful inference for locals; do not escape type problems with `any` or broad casts.
- Put shared UI in `src/UI`, settings inputs and their local hooks in `src/app/settings/components/inputs`, and feature views in the module's `components` folder. Keep chat and settings views with their owners.
- Compose small views with explicit props and children. Give repeated UI a focused named component. Avoid generic UI schemas, pass-through hooks, wrapper-only components, and abstractions with one trivial caller.
- Keep navigation, persistence, subscriptions, and interaction cleanup with their owner. Keep state updaters pure; write in event handlers or existing persistence hooks.
- Preserve slider preview/commit behavior and refs/animation frames for dragging and player volume. Do not send every pointer update through React state.
- Use Kick React helpers for discovery and mounting. Do not add DOM polling or selector mounts when a React-owned host exists. Native-only behavior needs a cleanup function, not an empty React view.
- Kick renders some native views and icons with its own React instance. Preserve their compiler exclusions and do not introduce ZenX hooks into those views.
- Import shared controls directly from their files. Reuse their behavior and editor framing instead of repeating markup.
- Keep shared SCSS in `src/assets/Scss/ui`, tokens in `src/assets/Scss/_tokens.scss`, and feature styles with their existing owner. Preserve classes and appearance during code-only cleanup.
- Use existing icon sources. Keep the source copyright/license comment on new icons and do not add an icon library.
- Explain constraints and browser quirks in comments. Remove narration, stale history, and commented-out dead code.
- Remove imports, helpers, styles, files, and artifacts made unused by the change. Clean adjacent dead code when removal is clearly safe; avoid an unrelated cleanup sweep.
- Do not introduce the restricted UI elements: `header`, `section`, `article`, `nav`, `aside`, `footer`, `strong`, `small`, `figure`, or `figcaption`. Native Kick hosts with those tags still need to be discoverable.

## Where code lives

- `src/app/site`, `src/app/chat`, `src/app/settings`: page startup and application views.
- `src/modules`: feature definitions, behavior, views, and module lifecycle.
- `src/composables`, `src/lib/Kick`: shared hooks, native hosts, Kick requests, realtime connections, and player integration.
- `src/content`, `src/background`: extension injection, bridging, and background work.
- `src/db`, `src/store`: persistence and application state. `src/common`, `src/types`: shared domain logic and types.
- `src/UI`, `src/assets`: shared controls, icons, and styles.
- `manifest.ts`, `vite.config.ts`, `scripts`: browser manifests, development generation, checks, and packaging.
- `public`, `release`: static extension assets and release output.

## Delivery and documentation

Keep implementation notes and temporary probes outside tracked source. Document durable decisions and hard-to-discover constraints; update or remove stale guidance instead of appending a history of fixes.

Commit, merge, push, or open a PR within the task's authorization. Follow [commit](.agents/skills/commit/SKILL.md) when committing and preserve unrelated work. Remove a worktree or branch only when requested and after verifying that it is clean and fully merged.

Use short user-facing changelog entries when requested: `Added:`, `Improved:`, or `Fixed:`. Describe the behavior; put implementation details in the commit description.

Explain what changed, why, what was checked, and any remaining limits in plain language. Do not claim a performance gain or browser fix beyond the evidence collected.

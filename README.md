# ZenX

ZenX is a browser extension that rebuilds the Kick chat experience with a faster, cleaner, and more customizable interface. It supports live streams, VODs, clips, popout chat, and the Kick creator dashboard.

## A Better Chat Experience

- Rebuilt chat with live events, chat history, replies, badges, and custom scroll behavior.
- Kick and 7TV emotes with suggestions, favorites, channel collections, and a dedicated emote menu.
- Synchronized VOD and clip chat replay.
- Detailed user cards with message history and moderation controls.
- Highlighted users, mentions, direct replies, and configurable colors.
- Clean settings menu with searchable, dynamic categories and synchronized settings across tabs.

## Moderation

- Inline delete, timeout, ban, unban, pin, and copy actions.
- Drag to Moderate and a live Moderation Logger.
- Keyword moderation rules with delete, timeout, and ban actions.
- Custom moderator commands, including bulk actions against matching messages.

## Modules

- Adaptive Speed, Auto Max Quality, Audio Compressor, and Local Time.
- Alternate chat backgrounds, emote sizing, timestamps, and accent colors.
- Move chat to the left, restore hidden viewer counts, and hide unwanted Kick elements.
- Customize both Kick and ZenX interface colors.

ZenX is built with React, TypeScript, SCSS, and a module-oriented architecture designed to stay clean and easy to extend.

## Development

Run `npm run dev` for Chrome/Helium, or `npm run dev:firefox` for Firefox, and load the unpacked extension from `dist/chrome-mv3-dev` or `dist/firefox-mv3-dev`. Reload the extension once when first switching to this workflow, then refresh your Kick tabs.

Development outputs are separate from `dist/chrome-mv3` and `dist/firefox-mv3`, which are used for production packaging. The `http://127.0.0.1/*` host permission belongs only to development addons.

The watcher announces completed builds locally (Chrome port 5173; Firefox port 5174). ZenX's background process receives these updates, so Kick needs no local-network permission. SCSS changes update styles in place. JavaScript and React changes refresh open Kick tabs after a successful rebuild. Failed builds keep the previous working version. No extension reload is needed for normal page code or style edits.

Manifest, content-script, or background changes still require an extension reload. If the watcher is slow or stopped, newly opened tabs use the packaged build and keep trying to connect. Starting the watcher reconnects them automatically; newer page code refreshes the tab and newer styles update in place. Production builds use packaged files only, with no localhost access or development update client.

## Packaging

- Chrome: `npm run package:chrome`
- Firefox: `npm run package:firefox`
- All: `npm run package:All`

Package archives are written to `release/`.

## Checking changes

Run `npm run check` to check TypeScript, ESLint, and all SCSS files without building the extension. `npm run check:styles` compiles styles in memory and checks pixel lengths. There is no test runner or test-file suite.

For behavior changes, verify the affected flow in the loaded extension: channel navigation and reconnects, sending/replying to chat, emote loading, Settings persistence, or VOD playback/downloads as applicable. Check the browser console and network responses. Static checks do not establish that these flows work; record which were actually checked.

## Agent skills

ZenX's skills live in `.agents/skills` and are discovered by Codex for this project. This includes UI, SCSS, React, architecture, performance, browser automation, and the `$test-zenx-firefox` testing workflow. Use the skills relevant to the current task.

`AGENTS.md` contains project rules rather than a skill catalog.

## Chat module UI

A module definition file can export `Chat`, a React component accepting the relevant fields of `ChatModuleProps`. The existing module loader discovers it and renders it under the chat providers. `items` contains session history; `rollingItems` contains the configured history window; `moderation` provides the current moderation controller. Each module owns its enable/disable behavior, DOM portals, and effect cleanup. Adding one requires no imports or feature-specific markup in `ChatApp.tsx`.

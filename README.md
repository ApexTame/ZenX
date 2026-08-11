# Overhaul Workspace

This folder is the clean-room implementation workspace for the ZenX overhaul.

## Goals

- start from zero inside this workspace;
- preserve the existing custom build pipeline and public assets;
- rebuild the UX/UI with the updated SCSS conventions;
- move the finished implementation into the main source tree once complete.

## Folder Structure

- `src/app` — shell UI, app-level composition, and orchestration
  - `src/app/settings` — settings interface and panels
  - `src/app/chat` — chat interface and related UI
- `src/modules` — module entry files, module-owned logic, and defined actions such as toggle, enable, disable, and other module-specific behaviors
- `src/site` — Kick-specific DOM hooks, routing, interception, event bridging, and browser-side behavior
- `src/lib` — API clients (Kick, 7TV), shared utilities, and domain helpers
- `src/hooks` — reusable hooks that are not tied to a single feature
- `src/store` — state containers, settings, and domain state
- `src/common` — generic utilities and shared helpers
- `src/types` — shared contracts and type definitions
- `src/constants` — shared constants, enums, and registry metadata
- `src/assets` — static resources: icons, images, and compiled SVG symbol maps

## Build Output

- `npm run dev` watches files and writes the unpacked development extension to `dist/chrome-mv3-dev`.
- `npm run build` writes the Chromium release extension to `dist/chrome-mv3`.
- Firefox development and release builds write to `dist/firefox-mv3`.

Keep the development command running while editing. Its stable development chunk names are replaced in place, so the output folder does not need to be deleted between changes.

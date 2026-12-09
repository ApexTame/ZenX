# ZenX

ZenX adds custom chat, 7TV emotes, moderation tools, and player controls to Kick. It runs on Chromium and Firefox.

ZenX is inspired by [7TV](https://github.com/SevenTV/Extension).

## Features

- **Chat** — History, replies, badges, highlights, and user cards. Chat replay follows playback on VODs and clips.
- **Emotes** — Kick and 7TV emotes with suggestions, favorites, and channel sets.
- **Player** — Adaptive Speed, Auto Max Quality, Audio Compressor, and Local Time.
- **Layout** — Move chat, hide page elements, restore viewer counts, and customize colors, timestamps, and emote sizes.

## Run from source

After cloning the repo, install dependencies with `npm ci --include=optional`, then run `npm run dev`. One Vite server at `127.0.0.1:5173` serves both browsers and watches for changes. Load the extension from the folder for your browser.

| Browser | Build folder |
| --- | --- |
| Chrome or Helium | `dist/chrome-mv3-dev` |
| Firefox | `dist/firefox-mv3-dev` |

- **Chrome or Helium.** Open `chrome://extensions`, enable **Developer mode**, and select the build folder with **Load unpacked**. On `kick.com` (and `dashboard.kick.com`), click the tune/site-settings icon left of the address bar → **Site settings** → set **Apps on device** to **Allow** so Kick can connect to the local Vite dev server (`127.0.0.1:5173`).
- **Firefox.** Open `about:debugging` and choose **This Firefox** → **Load Temporary Add-on**. Select `manifest.json` in the build folder. Load it again after restarting Firefox. On `kick.com` (and `dashboard.kick.com`), press `Ctrl+I` → **Permissions** → uncheck **Use Default** for **Access this device** and select **Allow** (or add `kick.com,dashboard.kick.com` to `network.lna.skip-domains` in `about:config`) so Kick can reach `127.0.0.1:5173`.

Refresh your Kick tabs after loading ZenX. In dev mode, Kick loads directly from the local Vite server with live HMR for React components and SCSS, and background or content script edits reload the extension automatically.

## Checks and packaging

Run `npm run check` for TypeScript, ESLint, and SCSS. For behavior changes, try the affected flow in the loaded extension. See [AGENTS.md](AGENTS.md) for the development workflow.

`npm run build` builds both extensions in `dist/chrome-mv3` and `dist/firefox-mv3`. Run `npm run package` to build both and write the Chromium, Firefox, and source ZIPs to `release/`.

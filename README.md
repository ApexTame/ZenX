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

## Packaging

- Chrome: `npm run package:chrome`
- Firefox: `npm run package:firefox`
- All: `npm run package:All`

Package archives are written to `release/`.

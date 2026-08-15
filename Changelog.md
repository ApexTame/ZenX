# August 15, 2026

- Added: Quick Send Message module with Ctrl + Enter sending that keeps the message in the chat input, including emotes.
- Added: Quick Copy module with separate emote-only, emote-and-text, and text-only modes.
- Fix: Replace copied text once instead of appending duplicate copies when messages share the same content.
- Fix: Match the Quick Copy cursor and inserted content to the selected mode, excluding emote names in text-only mode.
- Fix: Keep text-selection cursors in emote-only Quick Copy mode.
- Fix: Share the editor selection and input helpers between custom commands, quick send, and quick copy.
- Fix: Keep the classic content bridge and background entry free of ES module imports so Chrome and Firefox can load them safely.

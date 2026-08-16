# August 16, 2026

- Added: Choose a built-in or custom sound for highlighted messages.
- Changed: Highlighted and phrase-matched messages no longer show colored borders.
- Changed: Highlight controls are now separate options under Chat > User.
- Changed: Sound selection now uses an inline selector that unlocks custom audio controls when enabled.
- Changed: Custom highlight sounds now use a side-by-side file control without a preview action.
- Changed: Removed highlight sound settings and added an opt-in Highlight Yourself setting.

# August 15, 2026

- Fix: performance issue caused by Vod Chat.
- Fix: chat Paused that caused chat disappearing.
- Fix: Reuse the legacy KICK event class names while keeping the new gift card layout.
- Fix: Show the sender username on KICK gift cards instead of the generic KICK label.
- Fix: Normalize KICK gift cards from the actual KicksGifted payload and remove unsupported gift metadata.
- Added: Image-led KICK gift cards with native gift artwork, optional emote messages, and KICK amount styling.
- Added: KICK gift entrance, artwork, shimmer, and amount animations with tier and event-color theming.
- Fix: Preserve KICK gift artwork, id, type, tier, and pin-duration metadata when normalizing native gift events.
- Added: Quick Send Message module with Ctrl + Enter sending that keeps the message in the chat input, including emotes.
- Added: Quick Copy module with separate emote-only, emote-and-text, and text-only modes.
- Added: `/action timeout` durations with minute, hour, and day units for bulk moderation.
- Fix: Replace partial custom command input during menu completion instead of duplicating the command.
- Fix: Restrict `/action timeout` to whole-minute durations with a seven-day maximum, matching Kick.
- Fix: Replace copied text once instead of appending duplicate copies when messages share the same content.
- Fix: Match the Quick Copy cursor and inserted content to the selected mode, excluding emote names in text-only mode.
- Fix: Keep text-selection cursors in emote-only Quick Copy mode.
- Fix: Share the editor selection and input helpers between custom commands, quick send, and quick copy.
- Fix: Keep the classic content bridge and background entry free of ES module imports so Chrome and Firefox can load them safely.

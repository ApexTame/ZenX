---
name: changelog
description: Write clear, plain-language user-facing entries for ZenX's Changelog.md without developer jargon. Use when adding, editing, or preparing changelog entries for a feature, fix, or release.
---

# Changelog

Write entries in `Changelog.md` for everyday Kick viewers using ZenX, not developers.

## Voice and wording

- Write in plain, natural English describing what the user can now do, what feels better, or what stopped breaking.
- Avoid developer jargon, internal architecture terms, file names, setting IDs, and commit hashes (e.g., avoid words like *IndexedDB*, *manifest*, *React*, *DOM*, *CSS*, *refactor*, *pipeline*, *payload*, *hook*, *full-fetch*, or *state*).
- Keep each bullet to one concise sentence. Group closely related changes from the same feature into a single bullet instead of listing implementation details.
- When naming a setting, use its visible path in ZenX Settings (e.g., `Video > VODs & Clips`, `Appearance > Colors`).
- Don't add `Improved:` or `Fixed:` bullets for a brand-new feature introduced in the same unreleased section—describe it under `Added:` and fold any pre-release refinements into that entry instead.
- Skip purely internal changes (refactors, tooling, build scripts, lint fixes) unless they create a clear user-visible improvement.

## Format

`src/app/settings/components/Changelog.tsx` renders `Changelog.md` with a lightweight parser, so stick strictly to supported Markdown:

- Top-level headings: `# unrelease` for pending changes (keep the existing unreleased heading if one is already at the top), or `# Month Day, Year` (e.g., `# November 27, 2026`) when cutting a release.
- Single-level `- ` bullet list starting with `- Added:`, `- Improved:`, or `- Fixed:`.
- Inline formatting: use `` `code` `` only for user-typed chat commands (such as `` `/nuke` `` or `` `/regex` ``) and `**bold**` sparingly. Do not use Markdown links, nested lists, tables, or raw HTML.

### Good vs. dev-heavy examples

- Avoid: `- Improved: VOD transcript indexing with persistent IndexedDB caching and full-fetch manifest resolution.`
- Prefer: `- Improved: VOD transcript search loads faster, remembers loaded VODs when you come back, and loads chapters more reliably.`

- Avoid: `- Fixed: SelectBox portaled menu maxHeight clamping and trigger width overflow in ChatSearchUsers.`
- Prefer: `- Fixed: Stream Search dropdown menus cutting off or wrapping text in User Lookup and time-range filters.`

## Workflow

1. Inspect the relevant diff or commits (`git log`, `git show`, `git diff`) to understand the actual user-facing change.
2. Read the top of `Changelog.md` so new bullets match the existing section heading and don't duplicate an existing entry.
3. Add or update the concise `- Added:`, `- Improved:`, or `- Fixed:` bullet(s) under the top unreleased heading.
4. Run `git diff --check` and confirm the text reads naturally to a non-technical user. Only commit if requested.

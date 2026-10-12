# ZenX Agent Guide

Hello i go By Apex Online but my Extension Called ZenX. I am a software engineer and the creator of ZenX. I have been working on this project for a while and I am excited to share it with you. This guide will help you understand how to work with the ZenX codebase and how to contribute to the project.

## Project Overview

ZenX is a chrome extension for kick. where rebuilds the chat experience with a custom Rebuilt Chat, emote support, moderation tools, cosmetics, and a wide set of configurable modules for quality-of-life improvements

## Development Workflow

- Do not run `npm run build` inside agent sessions.
- Run `npm run dev` only when a change requires a it. or if the user does not already have the dev server running. Do not start it again if the user already has it running. This starts a local dev server and watches for changes.
- Run `npm run check` for TypeScript, ESLint, and Sass validation.
- Run `npx eslint [directory] --fix` if there are ESLint errors after running the check.
- Fix check failures until the project is green.
- Do not add test files or a test runner. Use static checks and verify changed behavior in the browser when available; report any unverified behavior.
- When a request includes many features or fixes, implement and verify them one at a time, run checks and get approval before moving to the next item.

# Codebase Organization

- Follow the existing codebase structure, naming conventions, and coding style.
- For Kick page integration, use the existing Kick React hook helpers to find and mount against React-owned hosts. Do not add DOM polling or selector-based mounts when a React host is available. Use the matched host for its own geometry and interactions, especially when a page has multiple chats.

## React UI Style

- Shared UI belongs in `src/UI`; input controls and their local hooks belong in `src/app/settings/components/inputs`. Feature views belong in their module's `components` folder. Keep Settings-specific views in `src/app/settings/components` and chat-specific views with their chat feature.
- Use small, explicit props and compose views with children. Reuse existing controls and editor framing instead of repeating their markup or adding a generic UI schema.
- Render repeated UI in named components with focused props rather than large inline render helpers. Keep interaction and data logic in local hooks when a view needs them; avoid hooks or wrapper components that only pass through to another function.
- Import shared UI and controls directly from their files. Keep feature views in `components`, and reuse `src/UI` and `src/app/settings/components/inputs` instead of adding another shared component container.
- Features that only control native Kick UI should use the existing React host helpers and a cleanup function. Do not add an empty React view, polling loop, or selector mount for those features.
- Keep navigation, persistence, subscriptions, and interaction cleanup in hooks with their owner. Keep state updaters pure; perform writes in event handlers or the existing persistence hooks.
- Preserve slider preview/commit behavior and the existing refs and animation frames used for dragging and player volume. Do not move every pointer update into React state.
- Keep shared styles in `src/assets/Scss/ui`, theme tokens in `src/assets/Scss/_tokens.scss`, and feature styles with their existing owner. Preserve existing classes and appearance during code-only refactors.
- Kick renders native sidebar views and shared icons with its own React instance. Preserve their compiler exclusions; do not introduce ZenX hooks into those native views.
- When adding new icons, use only the project's existing icon sources (such as Font Awesome or Lucide), include the source's copyright and license comment at the top of the icon file, and do not add any new icon libraries.

## Dead Code and Useless Code Removal

Proactively remove unused or unnecessary code with every change.

- Remove code that becomes unused as a result of your change.
- Clean up adjacent dead, redundant, or obsolete code when it is clearly safe to do so.
- Delete dead code rather than commenting it out.
- Check for orphaned files, imports, functions, classes, variables, configuration, and other artifacts that are no longer referenced.
- Before finishing, ask: "After my change, is there any code that nothing calls, imports, or references?"
- If the answer is yes, delete it rather than leaving it behind.

#### Memory Management

- Always dispose of timers, listeners, and observers in cleanup methods
- Use `dispose()` or cleanup functions in React `useEffect` hooks

### Restricted Elements

- `<header>`
- `<section>`
- `<article>`
- `<nav>`
- `<aside>`
- `<footer>`
- `<strong>`
- `<small>`
- `<figure>` / `<figcaption>` etc.

# Codebase Organization

```
ZenX/
├── public/               # Extension icons and static assets
├── release/              # Release packaging output
├── scripts/              # Build and style-check scripts
├── src/
│   ├── app/              # Chat and settings interfaces
│   ├── assets/           # Icons, images, and shared styles
│   ├── background/       # Service worker and background messaging
│   ├── common/           # Shared domain utilities and chat helpers
│   ├── composables/      # Reusable React hooks and feature logic
│   ├── content/          # Kick page integration and permission frame
│   ├── db/               # IndexedDB persistence and stored settings
│   ├── lib/              # External integrations and general utilities
│   ├── modules/          # Independent extension features
│   ├── store/            # Application state
│   ├── UI/               # Shared UI and editor framing
│   └── types/            # Shared TypeScript types
├── manifest.ts           # Chrome extension manifest
├── index.html            # Vite entry document
├── package.json          # Scripts and dependencies
├── vite.config.ts        # Vite configuration
└── tsconfig*.json        # TypeScript configuration
```

## Commit Message Guidelines

Use the following format:

<type>: <brief description>

Why:
<detailed explanation of the problem and motivation>

What changed:
<detailed explanation of the implementation>

Why this is better:
<in-depth explanation of the benefits, improvements, trade-offs, and why this approach was chosen over the previous one or reasonable alternatives>.

Use short, conventional types:

- feat: new feature
- fix: bug fix
- ref: refactor
- docs: documentation
- test: tests
- chore: maintenance/tooling
- perf: performance
- style: formatting/style-only changes
- build: build system/dependencies
- ci: CI/CD changes

Always choose the type that best describes the primary purpose of the commit.

## Changelog Wording

- Write short, simple text for users, matching the existing changelog style.
- Describe what users can do or what was fixed. Leave code details and technical explanations in the commit description.
- Use the existing `Added:`, `Improved:`, and `Fixed:` prefixes. Keep each entry focused on one change.

## Project Goal

The project should feel intentional from the first file you open: easy to understand, easy to extend, and free of scattered fixes.

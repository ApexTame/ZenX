# ZenX

ZenX is a chrome extension for kick. where rebuilds the chat experience with a custom Rebuilt Chat, emote support, moderation tools, cosmetics, and a wide set of configurable modules for quality-of-life improvements

## Description

This should feel like a module-oriented extension architecture with the same kind of deliberate structure and file naming discipline that makes mature extension codebases easy to navigate, without copying them directly.

That is the standard ZenX should aim for, inspired by the quality of mature extensions without copying their implementation directly.

The code should feel like it was written with maintainability in mind from the start, not patched over time.

## Core Rules

- Keep the code clean, simple, and typed.
- Use TypeScript strict typing.
- Prefer React with functional components and TSX.
- Keep pure utilities in `src/common/`.
- Do not use `any` or `readonly` unless absolutely necessary.
- Do not use a constant file for selectors.
- Use explicit return types for functions.
- Use existing types from `src/types/` when possible.
- Keep CSS class names simple and lowercase.
- Use descriptive variable names.
- Keep solutions minimal: prefer the smallest clean implementation that solves the problem clearly and is easy to read and maintain.
- Use composables in `src/composables/` with the `use*` prefix.
- if a Bug takes alot of trys to fix. and we ended up fixing it. remove the old dead code.
- any fixes or feat update the Changelog.md with Fix: [bug fixes] or Added: [Feat], if like dependacys updates and changing package system no need to add that and if its a new day use the new date also dont do Dev a like change logs non dev users wont know.
- only run the minimum number of tests necessary. and why? because some test are not necessary for some features thats be added.

## Development Workflow

- Do not run `npm run dev` or `npm run build` inside agent sessions.
- Run `npm eslint` and `npm eslint stc` to check for linting and type errors.
- Run if theres eslint errors after running it run `npx eslint [direactor] --fix` to fix them.
- Fix test and type errors until the project is green.
- Add or update tests for changes you make.
- When a request includes many features or fixes, implement and verify them one at a time; run tests and get approval before moving to the next item.

## HTML Elements and Attributes

### Restricted Elements

- `<header>`
- `<section>`
- `<article>`
- `<nav>`
- `<aside>`
- `<footer>`
- `<strong>`
- `<figure>` / `<figcaption>`

### Restricted Attributes

Do not use the following attributes:

- `role=`
- `type=` (on buttons, inputs, etc.)
- `data-*` — avoid excessive or unnecessary data attributes; do not create 10,000+ `data-[name]` variants

## Component Style

- Keep React components simple and readable.
- composable, focused components;
- custom hooks for reusable behavior;
- explicit state ownership;
- predictable effects with clear cleanup;
- readable prop interfaces and minimal prop drilling.
- Prefer functional components and hooks; place imports first, component logic next, then exports.
- effects should be obvious and well-scoped;
- UI code should be organized in a way that makes extending features straightforward.
- Use Scss Folder, for any Scss when styling components.
- Always nest SCSS styles instead of writing flat, hard-to-read styles.
- Keep SCSS minimal and avoid unnecessary properties or overly complex declarations.
- Prioritize accessibility and keyboard support.
- Use existing design tokens.
- avoid using custom event naming patterns or hierarchies like `ZenX:closeEvent`

## Changelog

When updating `Changelog.md`, follow this format:

### Format Rules

| Prefix     | Use For                  | Example                                 |
| ---------- | ------------------------ | --------------------------------------- |
| `Added:`   | New features             | `Added: Dark mode toggle in settings`   |
| `Fixed:`   | Bug fixes                | `Fixed: Login crash on iOS 15`          |
| `Changed:` | Notable behavior changes | `Changed: Default export format to CSV` |

### Date Headers

Add a new date header only when releasing on a **new calendar day**:

# August 15, 2026

Added: Export to PDF button in settings
Fixed: Images not loading on slow connections

# August 14, 2026

Added: Notification reminders for upcoming events
Fixed: Calendar sync failing when offline

Skip These
Do not add entries for:

Dependency updates
Package manager changes
Internal refactors
Build system changes

Write for end-users, not developers
Don't write:
Fixed: null pointer exception in auth,
Fixed: race condition in async/await,
Added: implemented JWT token refresh logic

Write instead
Fixed: App crashing when signing in with Google
Fixed: Settings sometimes not saving
Added: Stay logged in for 30 days

theses are examples.

## Project Goal

The project should feel intentional from the first file you open: easy to understand, easy to extend, and free of scattered fixes.

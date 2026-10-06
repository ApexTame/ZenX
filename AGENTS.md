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

## Skill Selection Workflow

The installed skills are targeted guidance, not a bundle to run for every task. For each user prompt, first identify the requested outcome and affected code or design slice, then run only the skills whose trigger directly matches. If the user names a skill, use that skill. If the task spans several areas, use every matching skill. Do not run unrelated UI, SCSS, React, architecture, or performance skills just because they are installed. Read each selected skill's `SKILL.md` and any required reference before editing. Existing ZenX rules, local architecture, and explicit user requirements take precedence over generic examples in a skill.

Before starting task work, tell the user in a concise commentary message which skills are being used for the current prompt and why they apply. If no installed skill matches, explicitly say that no additional skill is being used. Update the notice if the task scope changes, and only name skills whose instructions were actually read and followed.

### Architecture and planning skills

- `improve-codebase-architecture`: use when the prompt involves architecture, module structure, ownership, or a substantial refactor or cleanup. Inspect the affected module and recent hot spots for real deepening opportunities before changing structure. Use the `codebase-design` vocabulary: `module`, `interface`, `depth`, `seam`, `adapter`, `leverage`, and `locality`.
- `codebase-design`: use when a task changes a module's interface, seam, testability, or ownership. Apply the deletion test, keep interfaces small, and test through the module interface. Do not add an adapter or seam until there is real variation to support.
- `grill-me`: use for non-trivial plans or designs where requirements, constraints, dependencies, failure modes, migration needs, or verification choices need to be challenged. A narrow mechanical change does not require a grilling loop.

### Domain skills

- `scss-best-practices`: use when the prompt or changed slice includes SCSS, CSS, design tokens, or styling. Keep ownership aligned with ZenX's existing SCSS structure, use `@use`/`@forward`, keep nesting shallow, avoid unnecessary specificity and declarations, and validate the changed styles.
- `vercel-react-best-practices`: use when the prompt or changed slice includes React, TSX, hooks, rendering, data loading, bundles, or React performance. Apply only the relevant rule files; avoid waterfalls, unnecessary re-renders, accidental bundle growth, and premature memoization. Ignore Next.js-only guidance when it does not apply to this extension.
- `vercel-composition-patterns`: use when the prompt involves React component composition, compound components, context providers, render props, flexible component APIs, or refactoring components with too many boolean props. Read only the relevant rule files, and skip React 19 guidance unless the project uses React 19 or newer.
- `frontend-design`: use when the prompt asks for a new or reshaped interface. Establish a product-specific visual direction before coding, make typography and layout intentional, keep motion purposeful, and review responsive behavior, focus states, and reduced-motion behavior.
- `anti-ui-slop`: use when the prompt asks for UI design, redesign, polish, critique, or a pre-ship review. Start from ZenX's existing UI, components, tokens, and interaction language; load at most one relevant playbook; render and inspect the result when the environment supports it; and fix observable visual or interaction breakage.
- `performance`: use when the prompt or changed slice concerns loading, rendering, runtime responsiveness, network, storage, or bundle size. Establish evidence before optimizing, label static findings as hypotheses, and report comparable before/after conditions. Preserve existing project budgets and do not treat generic budgets as automatic pass/fail criteria.

### Explicit user-requested skills

- `browser-skill`: use only when the user explicitly names this skill or clearly asks for automation of their real Chromium browser. Do not activate it merely because a prompt mentions a browser, page, or web work. Do not use it for installation, instructions, local static work, or ordinary browser testing that does not require the user's logged-in browser.

The UIZZE package also installs `ui-design` and `ui-radar`; use them only when the prompt specifically needs their UI design or UI research workflows. Do not claim a skill, measurement, render inspection, or verification was completed unless its workflow was actually followed. Do not add dependencies, abstractions, markup, or styling solely to satisfy a skill example.

## Project Goal

The project should feel intentional from the first file you open: easy to understand, easy to extend, and free of scattered fixes.

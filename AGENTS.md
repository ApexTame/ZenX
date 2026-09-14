# ZenX

ZenX is a chrome extension for kick. where rebuilds the chat experience with a custom Rebuilt Chat, emote support, moderation tools, cosmetics, and a wide set of configurable modules for quality-of-life improvements

## Description

This should feel like a module-oriented extension architecture with the same kind of deliberate structure and file naming discipline that makes mature extension codebases easy to navigate, without copying them directly.

That is the standard ZenX should aim for, inspired by the quality of mature extensions without copying their implementation directly.

The code should feel like it was written with maintainability in mind from the start, not patched over time.

## Talking to me

- Use simple, non-technical language. Be concise and easy to understand.
- No em dashes in generated content, such as emails or app copy. Chat replies and code are exempt.

## Reading my prompts

- I often dictate my prompts. Focus on what I mean, even when the wording is rough.

## Doing the work

- Infer the outcome I want from the request, conversation, and project context. Include the ordinary steps needed to make that outcome usable, even when I have not listed each step. Keep this within the requested scope.
- Resolve routine uncertainty by inspecting the relevant context and making reasonable, reversible choices. Ask only when a missing answer would materially change the result and cannot be inferred. Continue independent work while waiting.
- Carry the work through the necessary implementation, integration, and relevant verification. An intermediate artifact, a passing build, or a list of findings is complete only when it satisfies the requested outcome. Keep explanations concise without shortening the work.
- In performance work, measure the actual bottleneck before changing it. Compare the same workload before and after, report the numbers and tradeoffs, and keep behavior intact.

## Verification

- Verify the result I’ll actually use, and be clear about anything you haven’t tested.
- Before ending, compare the result with my original request and later corrections. If my likely next message would ask for an obvious missing step within the authorized scope, complete that step now. If something remains blocked, state exactly what is unfinished and what prevents completion.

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
- Run only the checks relevant to the change; use `npm run check` for changes across the project.

## Development Workflow

- Do not run `npm run dev` or `npm run build` inside agent sessions.
- Run `npm run check` for TypeScript, ESLint, and Sass validation.
- Run if theres eslint errors after running it run `npx eslint [direactor] --fix` to fix them.
- Fix check failures until the project is green.
- Do not add test files or a test runner. Use static checks and verify changed behavior in the browser when available; report any unverified behavior.
- When a request includes many features or fixes, implement and verify them one at a time; run checks and get approval before moving to the next item.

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
- `frontend-design`: use when the prompt asks for a new or reshaped interface. Establish a product-specific visual direction before coding, make typography and layout intentional, keep motion purposeful, and review responsive behavior, focus states, and reduced-motion behavior.
- `anti-ui-slop`: use when the prompt asks for UI design, redesign, polish, critique, or a pre-ship review. Start from ZenX's existing UI, components, tokens, and interaction language; load at most one relevant playbook; render and inspect the result when the environment supports it; and fix observable visual or interaction breakage.
- `performance`: use when the prompt or changed slice concerns loading, rendering, runtime responsiveness, network, storage, or bundle size. Establish evidence before optimizing, label static findings as hypotheses, and report comparable before/after conditions. Preserve existing project budgets and do not treat generic budgets as automatic pass/fail criteria.

### Explicit user-requested skills

- `browser-skill`: use only when the user explicitly names this skill or clearly asks for automation of their real Chromium browser. Do not activate it merely because a prompt mentions a browser, page, or web work. Do not use it for installation, instructions, local static work, or ordinary browser testing that does not require the user's logged-in browser.

The UIZZE package also installs `ui-design` and `ui-radar`; use them only when the prompt specifically needs their UI design or UI research workflows. Do not claim a skill, measurement, render inspection, or verification was completed unless its workflow was actually followed. Do not add dependencies, abstractions, markup, or styling solely to satisfy a skill example.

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

| Prefix      | Use For                  | Example                                                                      |
| ----------- | ------------------------ | ---------------------------------------------------------------------------- |
| `Added:`    | New features             | `Added: Dark mode toggle in settings`                                        |
| `Fixed:`    | Bug fixes                | `Fixed: Login crash on iOS 15`                                               |
| `Imporved:` | Notable behavior changes | `Improved: Default export format to CSV, or Improved a module or performace` |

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

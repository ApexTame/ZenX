---
name: parallel-work
description: Coordinate ZenX feature threads and delegated agents using owned Git worktrees, focused file assignments, and shared browser testing. Use before starting a new feature thread or delegating work that could overlap another agent.
---

# ZenX Parallel Work

Read the checkout's `AGENTS.md`. Each feature thread owns a branch and worktree. Continue in that checkout across turns and keep independent features separate.

## Own the checkout

Check `git rev-parse --show-toplevel`, `git branch --show-current`, `git status --short`, and `git worktree list` before editing. Preserve unrelated edits and staged work. Switching branches in a shared folder does not isolate concurrent edits.

If the thread does not already have its own feature checkout, use `git worktree add -b` to create a unique branch and separate directory outside the project root. Choose an explicit base commit from the latest intended branch, including relevant local commits; fetch when remote updates are needed. Run every command with that worktree's absolute working directory. Keep an existing task's branch unless the user requests a change.

Install dependencies independently in each checkout with `npm ci --include=optional`. Never share `node_modules` between checkouts through junctions or symlinks; removing a worktree must not affect another checkout's dependencies.

Do not switch, reset, stash, clean, rebase, or remove another task's checkout to prepare yours. Keep unfinished worktrees and branches available for review.

## Delegate focused work

Use subagents when independent implementation, research, or review benefits a substantial task. Keep small tasks with one agent. Give each agent its scope, owned files, absolute checkout path, dependencies, and expected handoff.

Read-only agents and agents explicitly assigned non-overlapping edits may share the task's worktree. They must not switch its branch or run Git mutations concurrently. Use separate worktrees for overlapping edits. Coordinate shared files such as the changelog, package metadata, settings registration, and shared styles through the primary agent; keep formatting within the assigned scope.

Subagents return their branch/worktree, changed files or patch, checks, and remaining limits. The primary agent reviews and integrates their changes, runs `npm run check` on the combined result, and follows the user's instructions for commits, merges, and pushes.

## Coordinate live testing

The primary agent owns live browser verification. Use [browser-skill](../browser-skill/SKILL.md) for Helium/Chromium and [test-zenx-firefox](../test-zenx-firefox/SKILL.md) for Firefox, following the root guide's test-message scope.

Worktrees isolate source files, not installed extensions, browser profiles, or saved extension settings. Coordinate shared test resources before reloading an extension or changing settings. Verify that the loaded addon comes from the worktree under test. Reuse a watcher only for that worktree and browser target; avoid duplicate watchers and writes to another checkout's generated output.

Restore temporary settings, remove probes, and stop only processes and sessions owned by your task. Report the tested flow and any unavailable or unverified behavior when handing off.

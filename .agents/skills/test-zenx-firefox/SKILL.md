---
name: test-zenx-firefox
description: "Connect to the dedicated Firefox test profile and verify ZenX behavior using the existing Windows Selenium helper. Use when asked to connect Firefox, recover its testing connection, or test ZenX specifically in Firefox."
---

# Test ZenX in Firefox

Read the repository's `AGENTS.md` before working. Use the dedicated Firefox test profile for Firefox requests; Chromium browser automation cannot connect to it. For Helium/Chromium verification, use the project's [browser-skill](../browser-skill/SKILL.md).

The primary agent coordinates live testing across threads. The helper and dedicated profile are shared local resources: confirm that another task is not using them before navigating, reloading the addon, changing settings, or stopping a connection. Separate Git worktrees do not isolate this Firefox profile. Verify that the loaded addon belongs to the worktree being tested.

## Connect

On Apex's Windows machine, the existing helper is in `%LOCALAPPDATA%\ZenX\firefox-testing`. Read `Start-FirefoxTesting.ps1`, `session.cjs`, and `control.cjs` before using them. They are local tooling outside this repository; do not assume another checkout or machine has them. If they are missing, identify the missing setup and keep any Selenium dependencies and helper files outside ZenX's package dependencies.

The launcher uses `C:\Program Files\Mozilla Firefox\firefox.exe`, opens a dedicated profile, and installs `dist\firefox-mv3-dev` as a temporary addon. It initially opens Saab; navigate to the requested stream when different. Regular Firefox windows and their debugging preferences do not need to change.

Reuse a responding connection before starting another helper. The launcher returns before Firefox is ready; read its `runner.log` for readiness, then run `status`. Do not print `session.json`: it contains the loopback connection token.

```powershell
$firefoxTools = Join-Path $env:LOCALAPPDATA 'ZenX\firefox-testing'

# When session.json exists, check the current connection first.
node (Join-Path $firefoxTools 'control.cjs') status

# When there is no active session, launch the dedicated test window.
& (Join-Path $firefoxTools 'Start-FirefoxTesting.ps1')

# After startup reports ready, use the commands needed for the task.
node (Join-Path $firefoxTools 'control.cjs') snapshot
node (Join-Path $firefoxTools 'control.cjs') navigate 'https://kick.com/saab'
'return document.title;' | node (Join-Path $firefoxTools 'control.cjs') evaluate
node (Join-Path $firefoxTools 'control.cjs') screenshot 'firefox-check.png'
node (Join-Path $firefoxTools 'control.cjs') logs

# Stop this owned session when testing ends unless the user asks to keep it open.
node (Join-Path $firefoxTools 'control.cjs') stop
```

If the helper files exist but Selenium is missing, install it in the helper directory with `npm install --prefix "$firefoxTools" --no-save --package-lock=false selenium-webdriver`. Selenium Manager locates geckodriver. See [Selenium's Firefox documentation](https://www.selenium.dev/documentation/webdriver/browsers/firefox/) when changing the connection setup.

## Load current extension code

Check for an existing Firefox dev watcher before starting `npm run dev:firefox`. Start it only when changed addon code needs generation and no matching watcher is running. Use `dist\firefox-mv3-dev`; `dist\firefox-mv3` belongs to production packaging. Never run a release build during agent testing.

Confirm the launcher's extension path uses the dev folder. An addon loaded from the old path must be removed and loaded from the dev folder; reloading alone does not change its path. After subsequent generated-file changes, reload the temporary addon in `about:debugging#/runtime/this-firefox`, then reload the test page. Do not claim verification against code that is only changed on disk.

## Recover a stale connection

Inspect `runner.log`, `runner-error.log`, and the process recorded in `session.json` when `status` fails. The launcher does not repair stale session files automatically. Do not start duplicate helpers or kill unrelated Firefox windows.

Remove stale `session.json` and `reconnect.json` only after verifying the recorded helper and its owned Firefox are no longer running. Check that the resolved target paths stay inside the helper directory before deleting them. If the owned test window remains open, reconnect to it using its verified Marionette port; do not use a port from the user's regular Firefox profile.

## Verify and finish

Exercise the requested flow and capture the state that establishes its result. Screenshots and filtered console captures go to the helper directory. The current console helper captures messages containing `Adaptive Speed:`; it does not capture all console messages or automatically install the native audio timing probe.

For playback issues, distinguish choppy sound, audio/video drift, and latency behind live. Record Firefox version, active player modules and other blockers, quality, native IVS latency, playback-rate changes, visibility, and media events. Use matching conditions for comparisons. Short tests do not establish long-session audio sync.

Restore temporary settings and dispose of listeners, timers, and probes. Stop only the session you own unless the user requests that it remain connected. When the requested test needs chat messages, send only the minimum clearly marked test messages to `https://kick.com/apex-tame`; confirm the channel before sending. Other streams are for read-only or playback testing. Follow the user's authorization for other external actions. Keep connection tokens, credentials, cookies, and authentication storage out of logs and commits.

# ZenX performance and user-experience quality gate

Use this gate for performance and user-experience changes after applying all four guides linked from the parent skill. Set task-specific budgets and acceptance criteria before editing; preserve stricter existing project targets.

## Evidence

Record the affected journey, browser, device/load conditions, baseline, candidate, and relevant budgets. Use comparable measurements and representative workloads. Separate static reasoning, controlled regressions, browser observations, and field measurements. Reuse this evidence across the four review passes.

Validate relevant lifecycle paths such as first load, delayed readiness, SPA navigation, toggles, replaced hosts, background tabs, and restored tabs. State which Chromium and Firefox paths were actually exercised. Compilation alone cannot establish runtime responsiveness, smoothness, or playback correctness.

## Scoring

Score each dimension from 0 to 2, using its predefined acceptance criteria:

- **2:** Evidence shows the candidate meets the agreed criteria without a regression.
- **1:** Evidence shows partial success, but a measured shortfall or unresolved issue remains.
- **0:** The criteria fail or the necessary evidence is missing. Label missing evidence as unverified, not as a measured failure.

Assess dimensions against the affected feature's scope. An unchanged path can earn credit when verified against its baseline; do not award automatic points for an untested path. Explain scope exclusions and do not reduce the denominator to manufacture a passing result.

| Performance dimension | Evidence to assess |
| --- | --- |
| Startup and readiness | Time until the affected feature becomes usable; no unrelated work blocks the critical path. |
| Interaction responsiveness | Input, scrolling, seeking, and animation timings; relevant long tasks or dropped frames. |
| CPU and memory | Repeated work, renders, retained objects, and cleanup across the relevant lifecycle. |
| Network and storage | Request duplication, transfer volume, persistence writes, and resource costs within the agreed budgets. |
| Sustained load | Stable behavior under representative busy data, repeated navigation, and longer sessions. |

| User-experience dimension | Evidence to assess |
| --- | --- |
| First appearance | Useful loading feedback; no avoidable flash, duplicate controls, or delayed visibility. |
| Visual stability | Predictable placement and smooth transitions without jumping or flickering. |
| Control usability | Clear feedback, readable states, keyboard operation, and focus behavior for affected controls. |
| Native behavior | Playback, audio, chat, and Kick interactions remain correct for the changed journey. |
| Lifecycle consistency | Preferences and feature behavior remain reliable through relevant navigation, toggles, readiness, and browser paths. |

## Completion

Sum each table independently to produce **Performance: X/10** and **User experience: Y/10**. Both must be **at least 8/10**; averaging the scores cannot hide a failure in either area. A crash, broken playback, lost data, or another critical regression fails the gate regardless of the totals.

If either score is below 8, continue addressing the measured problems within the authorized scope and recheck the affected evidence. If required validation is unavailable, mark the gate pending and explain the missing check; do not inflate scores or claim completion. Do not broaden the task into unrelated rewrites or introduce production telemetry solely to obtain a score.

Report the two scores with a concise evidence summary, the result of each of the four review passes, and any unverified browser or lifecycle coverage. Keep this assessment in the task handoff unless a durable report was requested.

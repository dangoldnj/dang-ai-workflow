---
description: Run consecutive phases of an existing workflow without stopping at each phase boundary, until a hard stop or an optional "until" target. Use only when the user asks for autopilot.
---

# autopilot

Run consecutive phases without stopping at phase boundaries. Every other rule in formats/phase.md, formats/brief.md, and each phase file still applies. Invoking autopilot is the user's confirmation to advance past each phase boundary and completed step until a stop.

## Input
- Slug
- Optional target: `until <phase>` (stop after it completes or skips) or `until <step-id>` (stop when its Progress is `complete`)

## Do
- Read thoughts/shared/work/<slug>/brief.md and .claude/commands/formats/phase.md
- Repeat:
  - Run `continue` for the slug, stopping wherever it stops
  - Report one line: phase, ran or skipped, step ID if any
  - Stop if the target is reached or a stop below applies

## Stops
In addition to every stop from the validator, router, and phase files:
- Automated checks need tests or commands the agent may not run (see .claude/CLAUDE.md). Stop and give the user the exact commands to run; continue once the user reports the results.
- 30-approach has presented an approacha nd the user has not yet approved it.
- 50-plan has finished and the user has not yet approved the plan.
- 80-verify records `Status: fail`. Do not start rework until the user has discussed it.
- A test fails that is not declared as an expected failure (see formats/phase.md)
- A commit is needed that the plan does not list for the step
- `commits_authorized` is false and a step has finished 70-implement
- The router returns STOP `awaiting-merge`. Stop before `continue` confirms the merge; do not merge or record it. Tell the user to merge, then run `continue`.
- The context window is roughly 60-80% full, or compaction is near. Stop at the next phase boundary and tell the user to rerun autopilot in a new thread; all state is in the workspace files.

## Commits
When `commits_authorized` is true, approving the plan approves its planned commits for each step. Make them as their changes pass automated checks, following .claude/CLAUDE.md commit rules. If a step lists no commits, stop and propose them. Do not include workspace files under thoughts/ in step commits.

## Output
- Stop reason
- Phases run or skipped, steps completed, and commits made (hash and message)
- Validator warnings raised during the run
- Next command to run

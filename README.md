# dang-ai-workflow

Structured workflows for AI-assisted software engineering.

Created by Daniel Goldshlack <daniel@goldshlack.net>
Initial version: 2026-05-15

A structured, artifact-centric workflow for turning ambiguous ideas into validated implementations through staged reasoning, planning, execution, and verification.

Designed for modern coding agents such as Claude Code, Cursor, Codex, ChatGPT, and related AI-assisted development environments, it is suited to long-running, research-to-implementation, and architecture-heavy engineering work.

It provides:

- Explicit stages and human-confirmed phase boundaries
- Durable plans, decisions, progress, and verification records
- Validation and routing for resumable, cross-thread execution
- A searchable shared record of completed work

---

## Quick Start

> [!IMPORTANT]
> The included scripts require Node `>=22.18`.

### Installation

Copy the `.claude/` directory to the project root. For agents that read `AGENTS.md`, also copy the root-level `AGENTS.md` helper; it delegates to `.claude/CLAUDE.md`.

Alternatively, install once into a shared environment directory (e.g. `~/my-projects`) and open all your repos inside a single Cursor workspace - the workflow commands will be available across all of them.

No agent hooks are needed. The workflow's own validator checks `brief.md` and keeps the history of overwritten workspace files, so it works the same for any agent that follows the phase contract. Optionally, copy the `permissions` block from `.claude/settings.example.json` into `.claude/settings.json` to allowlist git status/diff, branch creation, and the workflow scripts.

### Running from Codex in WSL

Codex reads `AGENTS.md`, which delegates to `.claude/CLAUDE.md`, so the same commands apply. Ask it to follow a command file directly, for example "Follow `.claude/commands/continue.md` for the slug `<slug>`".

Claude Code on native Windows and Codex in WSL can share one checkout, with Codex opening it through `/mnt/<drive>/...`. Both run the workflow scripts with `node` from the repository root, so Node `>=22.18.0` must be on the PATH of the shell Codex uses. Workspace history behaves the same from either side, and a file whose only change is its line endings (CRLF vs LF) is not archived. Do not run both agents on the same workspace at the same time.

### Updating an installed copy

Once installed, `sync-workflow.ts` pulls newer workflow files from upstream in place, so you do not have to re-copy directories by hand:

```bash
# preview what would change
node .claude/scripts/sync-workflow.ts --commands --scripts --dry-run

# apply the update, dropping files upstream no longer ships
node .claude/scripts/sync-workflow.ts --commands --scripts --prune

# also update CLAUDE.md, keeping its LOCAL OVERRIDES section
node .claude/scripts/sync-workflow.ts --claude-md --dry-run
```

Pass `--commit` to pin to a specific commit instead of tracking upstream `main`, and `--root` to update a repository other than the current one. `--prune` deletes downstream files, so preview with `--dry-run` before the first pruning sync in a repo. See the [scripts reference](.claude/scripts/README.md#workflow-sync) for the full flag list.

#### Upgrading from hook-based history

Earlier versions archived workspace files and validated `brief.md` through Claude Code hooks installed by `setup-hooks.ts`. The validator now does both, and the hooks are gone. Sync never edits settings files, so before syncing:

1. Remove the `PreToolUse` and `PostToolUse` entries that run `.claude/scripts/hooks/*.cjs`, and any `setup-hooks.ts` permission, from `.claude/settings.json` and `.claude/settings.local.json`.
2. Sync with `--prune` to delete `.claude/scripts/hooks/` and `setup-hooks.ts`, and with `--claude-md` to drop the `setup-hooks.ts` exception from `CLAUDE.md`.

If the hook entries stay and `--prune` deletes their scripts, every file write reports a hook error. Without `--prune` the old hooks keep archiving alongside the validator; nothing is archived twice, but the hooks are no longer maintained.

### Starting a new task

```
execute .claude/commands/run-workflow.md
task: [ticket url]
<title>[ticket title]</title>
<description>[ticket description]</description>
<additional_context>[any additional context that might help]</additional_context>
```

Let the context window fill to roughly 60-80% before moving on, or start a new thread if you think the next phase would benefit from a fresh context window.

### Continuing in a new thread

```
execute .claude/commands/continue.md
slug: [workflow slug]
```

### Running without phase-boundary stops

`autopilot` runs consecutive phases without waiting for confirmation at each boundary. Every other workflow rule still applies, and it stops on its own at decisions that need you: approach approval, manual verification, failed verification, conflicts, test runs, and commits the plan did not list.

```
execute .claude/commands/autopilot.md
slug: [workflow slug]
until: [optional phase or step ID, e.g. 50-plan or B4]
```

A common pattern is to run `until: 50-plan`, review the plan and its planned commits, then run autopilot again for implementation. Autopilot stops when the context window runs high, so you can resume it in a fresh thread.

The workflow automatically builds a shared knowledge base upon completion of each workflow run, stored under `thoughts/shared/` - see [Generated at runtime](#generated-at-runtime), below.

### Workflow documentation

- [Commands reference](.claude/commands/README.md): workflow phases, routing, resumptions, and command behavior.
- [Scripts reference](.claude/scripts/README.md): validation, run history, migration, recovery, summaries, and in-place synchronization.

---

## Workflow at a Glance

```
00  Context             (self-gating: skips if not needed)
  |
10  Ask Questions       (self-gating: skips if not needed)
  |
20  Research            (self-gating: skips if not needed)
  |
30  Discuss
  |
40  Structure
  |
50  Plan
  |
60  Prep
  |
70  Implement           (loops between 60 & 70 for each plan step)
  |
80  Verify
  |
90  Close
```

Phases 00, 10, and 20 are self-gating and record a Decision when skipped. Phases 30 through 90 always run. Each phase stops at its boundary and waits for explicit user confirmation before advancing.

The workflow treats plans, decisions, implementation progress, and verification results as durable artifacts that later phases—and later sessions—can inspect and validate.

---

## Repository Structure

### In the repository

```
.claude/
  CLAUDE.md                       # Root agent directives (role, rules, environment, style)
  settings.example.json           # Permission allowlist for git and the workflow scripts (optional)
  commands/                       # Workflow phases, helpers, formats, and command reference
    formats/                      # Brief, phase, and presentation contracts
    legacy/                       # Retired command set, kept for reference only
  scripts/                        # Workflow tooling and scripts reference
    validate-brief.ts             # Structural validator and phase router
    migrate-brief.ts              # Brief format migration
    summarize-briefs.ts           # Report on active work and promoted artifacts
    sync-workflow.ts              # In-place update from upstream
    lib/                          # Parsing, validation, and reporting internals
    *.test.ts                     # Node test-runner suites
.github/workflows/ci.yml          # Type-check and test on push and pull request
AGENTS.md                         # One-liner: delegates to .claude/CLAUDE.md (optional)
LICENSE                           # Apache-2.0
```

### Generated at runtime

Not in the repository; created per-project.

```
thoughts/
  shared/
    work/<slug>/                  # Active workflow workspace (complete run record)
      history/                    # Prior versions of overwritten workspace files
      .run-start/                 # Current run's starting files (validator-owned, gitignored)
    research/<date>-<slug>.md     # Promoted on close
    discussions/<date>-<slug>.md  # Promoted on close
    plans/<date>-<slug>.md        # Promoted on close
    briefs/<date>-<slug>.md       # Promoted on close
  archived/
    work/<slug>/                  # Archived workspaces (optional)
```

Shared artifacts accumulate over time as a searchable long-term record:

```bash
grep -r "auth flow" thoughts/shared/
```
... and appear in a human-readable summary:
```bash
node .claude/scripts/summarize-briefs.ts
```

---

## Known Limitations / In Progress

This is an actively evolving workflow used in production. Rough edges being worked on:

- **Scratch file retention**: canonical phase scratch files such as `60-prep.md` represent the current phase state and are overwritten. The validator automatically preserves the version each phase run started from under `work/<slug>/history/`, whichever agent or tool made the change, so there is no need to back files up by hand. This relies on the agent running the phase precheck and the final validation the phase contract requires: a run whose final validation is skipped is filed at the next precheck, and a run started without a precheck has no staged files and leaves no history.
- **Git authorization**: the agent can be zealous with commits. If you intend to use `commits_authorized: true`, add additional context comments to constrain this as desired.

---

## License

Licensed under the Apache License, Version 2.0.

Copyright 2026 Daniel Goldshlack. See the [LICENSE](LICENSE) file for the full terms.

# Workflow Scripts

Tooling that supports the workflow commands. Each script is standalone and dependency-free.

| Script | Purpose |
|---|---|
| [`validate-brief.ts`](#brief-validator) | Check `brief.md` against the workflow invariants |
| [`migrate-brief.ts`](#brief-migration) | Upgrade old text-keyed briefs to `brief_version: 2` |
| [`summarize-briefs.ts`](#brief-summary) | Report on active work and promoted artifacts |
| [`sync-workflow.ts`](#workflow-sync) | Pull upstream `.claude/` updates into this repository |

## Runtime

> [!IMPORTANT]
> These scripts require Node `>=22.18.0`. They rely on Node's native TypeScript
> type stripping to run `.ts` files directly, with no build step.

On older versions the failure mode depends on whether type stripping is available at all:

| Node version | What happens |
|---|---|
| `>= 22.18` | Supported. Type stripping is on by default |
| `22.6 - 22.17` | Type stripping sits behind `--experimental-strip-types`. With that flag, the scripts exit `2` with a `requires Node >= 22.18.0` message. Without it, Node cannot load the file |
| `< 22.6` | No type stripping. Node cannot load the file |

When Node cannot load the file, the error is `TypeError: Unknown file extension ".ts"` or `ERR_UNKNOWN_FILE_EXTENSION`. That message means "upgrade Node," not a bug in the script.

---

## Brief Validator

`validate-brief.ts` checks `thoughts/shared/work/<slug>/brief.md` against the workflow invariants. It runs after every phase write, and errors block the phase from advancing.

### Usage

```bash
# validate the current state of a workspace
node .claude/scripts/validate-brief.ts thoughts/shared/work/<slug>

# check the preconditions for entering a specific phase; if they pass, this starts a phase run
node .claude/scripts/validate-brief.ts thoughts/shared/work/<slug> 70-implement

# ask the router which phase should run next
node .claude/scripts/validate-brief.ts --next thoughts/shared/work/<slug>

# machine-readable output for tooling
node .claude/scripts/validate-brief.ts --format json thoughts/shared/work/<slug>

# print every invariant code the validator can emit
node .claude/scripts/validate-brief.ts --list-invariants

# recover a workspace left in an unrepairable state
node .claude/scripts/validate-brief.ts --restore thoughts/shared/work/<slug>
```

### Arguments

| Argument | Effect |
|---|---|
| `<workspace-path>` | Required, except with `--list-invariants` |
| `[before-phase]` | Optional second positional. Validates the preconditions for entering that phase and, if they pass, starts a phase run (see [Run History](#run-history)). Rejected with `--next` and `--restore` |

### Flags

| Flag | Effect |
|---|---|
| `--next` | Report the next phase instead of validating a transition |
| `--format text\|json` | Output format, default `text`. `--json` is an alias for `--format json` |
| `--list-invariants` | Print the full invariant catalog. Takes no positional arguments |
| `--restore` | Overwrite `brief.md` with the validator-owned `.brief.last-valid.md` snapshot, discarding current state. Fails if no snapshot exists yet |
| `--help`, `-h` | Print usage. Note that usage goes to stderr and the process exits `2` |

### Exit codes

| Code | Meaning |
|---|---|
| `0` | Validation passed. Warnings may still be present |
| `1` | Validation completed and one or more errors were found |
| `2` | Usage error, parse failure, or validator runtime failure, including a failure to file, stage, or record a phase run |

### JSON output

`--format json` emits:

```json
{
  "ok": false,
  "violations": [
    {
      "severity": "error",
      "invariant": "goal-missing",
      "message": "Goal must not be empty",
      "location": "Goal"
    }
  ]
}
```

With `--next`, the output also includes `next`:

```json
{
  "ok": true,
  "violations": [],
  "next": {
    "kind": "phase",
    "phase": "60-prep",
    "reason": "Plan has unchecked items and no active current_step"
  }
}
```

If validation has errors, `--next` returns a stop action with reason `validation-errors`.

### Invariant catalog

Run `node .claude/scripts/validate-brief.ts --list-invariants` to print every invariant code that the validator can emit. Use `--format json` when another tool needs the list.

---

## Run History

The validator preserves workspace files before a later phase overwrites them. Phase outputs such as `60-prep.md` and `70-implement.md` are rewritten for every step, and `50-plan.md` may be amended mid-implementation; run history keeps the version each phase run started from. It needs no agent hooks, so Claude Code, Codex, and shell writes are all covered, but it depends on the agent running the validator as the phase contract requires.

### Phase runs

A passing phase precheck (`validate-brief.ts <workspace> <phase>`) starts a phase run:

1. It files the previous run, if `.phase-run.json` names one. This catches writes made after that run closed, and runs whose final validation never happened.
2. It stages every eligible workspace file into `<slug>/.run-start/files/`, mirroring subdirectories, then writes `<slug>/.run-start/run.json` as `{ "run": <n> }` last.
3. It records `{ "run": <n>, "phase": "<phase>", "outcomes": <count> }` in `.phase-run.json`, where `outcomes` is the number of phase outcome Decisions (`[ran]`, `[ran: <step>]`, `[skipped]`) in `brief.md` when the run started.

A passing universal validation (`validate-brief.ts <workspace>`) files the run once the brief holds more outcome Decisions than `outcomes`, which happens when the phase appends its own outcome, and then adds `"closed": true` to the marker. `--next`, `--restore`, and `--list-invariants` neither stage nor file.

Each precheck increments `run`. The first one in a workspace starts at one more than the higher of the outcome count and the highest run already archived in `history/`, so numbering continues past earlier archives without a migration. Rerunning a precheck mid-phase files the current run and starts a new one.

### Filing

Filing run N archives nothing unless `.run-start/run.json` names run N, so a run started before staging existed, or a staging that failed part-way, files nothing. Otherwise, for each staged file:

- If the workspace copy is missing, or differs after normalizing CRLF to LF, the staged copy is archived to `<slug>/history/<name>[.<step>].<NNN><ext>`.
- Unchanged files, and files whose only change is their line endings, are not archived.
- Files created during the run have no staged copy and are not archived.
- A file is archived at most once per run: an existing archive for run N, under any label, blocks another. A second change made after the run was filed is not archived.

In run 12:

| Archived file | Contains | Archive name |
|---|---|---|
| `60-prep.md` | `Selected step: B2` | `history/60-prep.B2.012.md` |
| `70-implement.md` | `Step: B2` | `history/70-implement.B2.012.md` |
| `50-plan.md` | no step line | `history/50-plan.012.md` |
| `notes/a.md` | no step line | `history/notes/a.012.md` |

The step label comes from the staged contents, so it always names the step those contents belong to. Labels must be plain IDs (`[A-Za-z0-9_-]+`); anything else is archived without a label.

### Exclusions and ownership

`brief.md`, `.brief.last-valid.md`, `.phase-run.json`, and everything under `history/` and `.run-start/` are never staged or archived. `brief.md` is protected by the validator snapshot and append-only rules instead.

`.phase-run.json` and `.run-start/` are validator-owned; do not edit them. `.run-start/` is transient and gitignored; `history/` is part of the run record and is committed.

If filing, staging, or recording the run fails, the validator exits `2`. A failed precheck records no new run, so the phase does not start.

---

## Brief Migration

`migrate-brief.ts` upgrades old text-keyed briefs to `brief_version: 2`.

### Usage

```bash
# preview the rewrite
node .claude/scripts/migrate-brief.ts thoughts/shared/work/<slug>

# apply it
node .claude/scripts/migrate-brief.ts --write thoughts/shared/work/<slug>
```

### Flags

| Flag | Effect |
|---|---|
| `--write` | Apply the migration. Without it, the migrator reports what would change and writes nothing |

### Behavior

The migrator rewrites only `brief.md`. It:

- Adds IDs to Plan, Acceptance Criteria, Conflicts, and Unknowns.
- Rewrites `current_step`.
- Rewrites Progress `Step:` references.
- Rewrites Acceptance Criteria deferral Decisions.

It does not edit phase scratch files such as `60-prep.md`. Those must be updated manually if validation reports a stale `Selected step:` line.

---

## Brief Summary

`summarize-briefs.ts` summarizes active work briefs and promoted artifacts.

### Usage

```bash
# human-readable report
node .claude/scripts/summarize-briefs.ts

# include summaries for promoted briefs, not just slug and close date
node .claude/scripts/summarize-briefs.ts --verbose

# machine-readable output
node .claude/scripts/summarize-briefs.ts --json

# report on a repository other than the one containing this script
node .claude/scripts/summarize-briefs.ts --root /path/to/repo

# report on every project directly inside a parent folder
node .claude/scripts/summarize-briefs.ts --root /path/to/projects
```

### Flags

| Flag | Effect |
|---|---|
| `--verbose` | Include summaries for promoted briefs. By default they list only slug and close date. For a parent folder, also append each project's full report |
| `--json` | Emit the report as JSON instead of formatted text |
| `--root PATH` | Repository root or parent folder to scan. Defaults to the folder whose `.claude` contains this script |

### Behavior

The mode depends on the selected root:

- **Single project:** the root contains `thoughts/shared/work`. Only that project is reported.
- **Parent folder:** the root has no `thoughts/shared/work`, but one or more immediate sub-folders do. Each of those is reported; other sub-folders are ignored, and deeper folders are not searched. The projects do not need an up-to-date workflow install.

A single-project report orders output as:

1. Shared artifacts, counted under `thoughts/shared/{briefs,research,discussions,plans}`.
2. The active-brief summary.
3. Open-brief details.

A parent-folder report lists open briefs grouped by project, then one line of totals per project, then any problems. With `--json` it emits `{ "projects": [{ "project": "<folder>", "report": { ... } }] }`, where `report` has the single-project shape. A project that cannot be read is listed as a problem and does not stop the others.

### Exit codes

| Code | Meaning |
|---|---|
| `0` | Summary completed with no reported problems |
| `1` | Summary completed, but one or more files could not be read or parsed |
| `2` | Usage error, or neither the selected root nor any immediate sub-folder contains `thoughts/shared/work` |

---

## Workflow Sync

`sync-workflow.ts` copies a selected upstream workflow directory into the current repository's `.claude` directory, so an installed copy of the workflow can be updated in place.

### Usage

```bash
# preview what a full update would change
node .claude/scripts/sync-workflow.ts --commands --scripts --dry-run

# update the commands directory from upstream main
node .claude/scripts/sync-workflow.ts --commands

# pin to a specific commit
node .claude/scripts/sync-workflow.ts --scripts --commit 7438941

# update another repository, staying convergent with upstream
node .claude/scripts/sync-workflow.ts --commands --scripts --root /path/to/repo --prune
```

### Flags

| Flag | Effect |
|---|---|
| `--commands`, `--scripts` | Which directories to update. Pass both to update both |
| `--claude-md` | Also update `.claude/CLAUDE.md`, keeping its `## LOCAL OVERRIDES` section. At least one of `--commands`, `--scripts`, or `--claude-md` is required |
| `--commit REF` | Upstream ref to sync from. Defaults to `main` |
| `--root PATH` | Repository to update. Defaults to the current working directory |
| `--prune` | Also delete downstream files that the upstream commit no longer ships. Off by default |
| `--dry-run` | Report what would be copied and pruned without writing anything |

### Behavior

By default the script overwrites matching files but leaves additional files already present in the destination untouched. `--prune` also removes downstream files, and any directories left empty, that upstream no longer ships, so the destination stays convergent with upstream.

`--claude-md` replaces everything above the `## LOCAL OVERRIDES` heading with upstream's version and keeps the local overrides section verbatim. It warns, listing each line, when lines above that heading are not in upstream and would be dropped. Those are either your local edits or lines upstream removed; the script cannot tell which. It also warns when the local file has no overrides section and is replaced entirely. Preview with `--dry-run`, and move any lines you want to keep under `## LOCAL OVERRIDES` first.

> [!WARNING]
> `--prune` deletes files. Combine it with `--dry-run` to preview the deletions
> before the first pruning sync in a repository.

Ref resolution has two paths:

- Branches, tags, and full commit SHAs are fetched directly.
- If the upstream host rejects the ref, which is common for abbreviated SHAs, the script falls back to fetching `main` and resolving the ref locally. This succeeds only when the commit is reachable from `main`.

The upstream repository does not publish tags, so pinning currently means naming a branch or a commit SHA.

---

## Development

The scripts have no dependencies and no build step. Both commands run from the `.claude/scripts` directory.

```bash
# run the full test suite on Node's built-in runner
node --test "*.test.ts"

# type-check without emitting
npx --yes -p typescript@5.7.3 tsc --noEmit
```

`npm test` is equivalent to the first command; there is nothing to install beforehand.

CI runs both on every push to `main` and on every pull request, pinning TypeScript to the version above.

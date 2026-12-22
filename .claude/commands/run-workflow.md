---
description: Start a new brief-driven workflow. Creates thoughts/shared/work/<slug>/ with a task file and initial brief, then stops. Use when the user asks to start a workflow for a task, plan, or spec.
---

# run-workflow

Initialize and execute a workflow.

Input:
- Task

Do:
- Create a short kebab-case slug from the task
- Read .claude/commands/formats/phase.md
- Create workspace: thoughts/shared/work/<slug>/
- Write the task description to <workspace>/task.md
  - If the user provided the task as prose, write that prose
  - If the user referenced an external file (plan, spec, doc), read that file and write a 1-paragraph summary plus a reference to the original
- Write this workflow to: <workspace>/workflow.md
- Write <workspace>/brief.md:
  - Follow format guidelines in: .claude/commands/formats/brief.md
  - Frontmatter: brief_version: 2, slug, status: not-started, current_phase: null, current_step: null, commits_authorized (ask user), created (today)
  - Goal: 1-2 sentences describing what the completed work for this slug will look like. Derived from task.md. This describes the work the workflow will deliver, not the act of running the workflow.
  - Acceptance Criteria: if known, write checkbox items with stable `AC` IDs; otherwise empty
  - Verification: write the initial non-passing Verification record from .claude/commands/formats/brief.md so the brief passes validation before 80-verify replaces it.
  - Constraints: derived from task.md, if any are stated. These describe constraints on the work itself, not on the workflow execution. Tag each entry with [init].
- Validate and route <workspace>/brief.md with: node .claude/scripts/validate-brief.ts --next <workspace>
- If validation reports errors, fix the initialized brief before stopping
- If the validator does not return NEXT 00-context, report the result and stop
- Stop after initialization

Output:
- Slug
- Workspace
- Next command to run: validator-reported NEXT phase

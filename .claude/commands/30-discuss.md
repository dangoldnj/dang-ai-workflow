# 30-discuss

Evaluate approaches.

## Should I run
Always runs. Every task needs at least a brief approach decision.

For trivial tasks, the output may be a single paragraph identifying the obvious approach.

## Inherits
formats/phase.md

## Optional inputs
- thoughts/shared/research/
- thoughts/shared/plans/

## Write
- <workspace>/30-discuss.md
- <workspace>/brief.md (sections: Approach, Acceptance Criteria, Decisions, Unknowns)

## Do
- Describe current state
- Describe desired state
- Evaluate the chosen approach as a whole
- For each material technical decision:
  - Identify what must be true for it to work
  - Identify supporting evidence or missing evidence
  - Identify other decisions that depend on it
  - Check for contradictory requirements or assumptions
- Record unresolved dependencies in brief.md Unknowns
- Resolve contradictions before requesting approach approval
- List viable approaches ranked by fit
- Choose and validate one approach
- Note any historical files consulted
- Present current state, design options, and open questions
- Ask only questions that cannot be answered from codebase research
- Write Acceptance Criteria as checkbox items with stable `AC` IDs, e.g. `- [ ] [AC1] Criterion`
- Follow presentation guidelines in: .claude/commands/formats/presentation.md
- Lead with the chosen approach and confidence level
- Classify the supporting claims of each material technical decision:
  - Verified: supported by cited evidence
  - Assumed: plausible but unverified; document the consequence if incorrect
  - Unknown: requires investigation
- Record material unverified assumptions and Unknowns in brief.md Unknowns before planning
- Present the chosen approach to the user and wait for explicit approval before recording it as a Decision
- After explicit approval, append `- [30-discuss] [approach: <name>] [rationale] [user-confirmed]` to Decisions

## Constraints
- Present risks before benefits
- Do not assume missing data
- Only use historical files when clearly relevant
- Never record an unconfirmed approach Decision

## Do not
- Plan implementation steps

## Output
- Open decisions
- Current
- Desired
- Choice
- Risks
- Supporting evidence for material technical decisions
- Compatibility assessment across material decisions
- Unverified assumptions and consequences if incorrect
- Options ranked
- Validation rationale
- Confidence level (high / medium / low)
- Confidence level justification per option
- Historical references

After presenting the output, stop for user approval. Only after approval write the
Approach section, Acceptance Criteria, and confirmed approach Decision.

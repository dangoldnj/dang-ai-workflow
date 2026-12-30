import type { DecisionEntry, ParsedBrief } from '../types.ts';
import { validationError } from './common.ts';
import { parsePhaseOutcome } from './phase-accounting.ts';
import type { ValidationViolation } from './types.ts';

export const checkPlanFollowsApproach = (
  brief: ParsedBrief,
): ValidationViolation[] => {
  const decisions = brief.sections.Decisions;
  const planIndex = decisions
    .map(d => d.step === '50-plan' && parsePhaseOutcome(d.choice) === 'ran')
    .lastIndexOf(true);

  return decisions.slice(planIndex + 1).some(isDiscussApproachDecision)
    ? [
        validationError(
          'plan-older-than-approach',
          'The approach changed after the latest 50-plan run; rerun 40-structure and 50-plan',
          'Decisions',
        ),
      ]
    : [];
};

export const checkApproachConfirmation = (
  brief: ParsedBrief,
): ValidationViolation[] => {
  const approachDecisions = brief.sections.Decisions.filter(
    isDiscussApproachDecision,
  );

  if (approachDecisions.length === 0) {
    return [
      validationError(
        'plan-without-approach-decision',
        '50-plan is running without a 30-discuss approach Decision',
        'Decisions',
      ),
    ];
  }

  if (approachDecisions.at(-1)?.userConfirmed) {
    return [];
  }

  return [
    validationError(
      'plan-without-confirmed-approach',
      '50-plan is running without a user-confirmed 30-discuss approach Decision',
      'Decisions',
    ),
  ];
};

const isDiscussApproachDecision = (decision: DecisionEntry): boolean =>
  decision.step === '30-discuss' && /^approach\b/i.test(decision.choice);

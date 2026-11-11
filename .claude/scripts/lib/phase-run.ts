import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HISTORY_DIR, PHASE_RUN_FILE } from './constants.ts';
import type { ParsedBrief, Phase } from './types.ts';
import { parsePhaseOutcome } from './validate/phase-accounting.ts';

// `outcomes` is the count of phase outcome Decisions when the run started;
// the run's own outcome Decision raises the count past it.
export type PhaseRun = { run: number; phase: Phase; outcomes: number };

// A passing phase precheck starts a phase run. The run is recorded in its
// own file so the workspace history hook can tell a phase's late writes from
// the next run's first write, which the count of phase outcomes in Decisions
// cannot. Without an earlier record, numbering continues past both that count
// and the highest run already archived, since a late write may have taken
// the archive slot the count would assign next.
export const nextPhaseRun = (
  workspace: string,
  brief: ParsedBrief,
  phase: Phase,
): PhaseRun => {
  const previous =
    readPhaseRunMarker(workspace)?.run ??
    Math.max(
      countPhaseOutcomes(brief),
      findHighestArchivedRun(join(workspace, HISTORY_DIR)),
    );

  return { run: previous + 1, phase, outcomes: countPhaseOutcomes(brief) };
};

export const recordPhaseRun = (workspace: string, phaseRun: PhaseRun): void =>
  writeFileSync(
    join(workspace, PHASE_RUN_FILE),
    `${JSON.stringify(phaseRun)}\n`,
    'utf8',
  );

// The marker as found on disk. Markers written before runs were filed have
// no `outcomes`; `closed` is set once the run has been filed.
export type PhaseRunMarker = {
  run: number;
  phase?: string;
  outcomes?: number;
  closed?: boolean;
};

export const readPhaseRunMarker = (
  workspace: string,
): PhaseRunMarker | undefined => {
  const path = join(workspace, PHASE_RUN_FILE);

  if (!existsSync(path)) {
    return undefined;
  }

  const marker = JSON.parse(readFileSync(path, 'utf8'));
  const run: unknown = marker?.run;

  if (typeof run !== 'number' || !Number.isInteger(run) || run < 1) {
    throw new Error(`${PHASE_RUN_FILE} has no positive integer "run"`);
  }

  return marker as PhaseRunMarker;
};

// A run's own outcome Decision raises the count past the one recorded when
// it started. A legacy marker cannot tell, so its run counts as finished.
export const isRunOutcomeRecorded = (
  marker: PhaseRunMarker,
  brief: ParsedBrief,
): boolean =>
  typeof marker.outcomes !== 'number' ||
  countPhaseOutcomes(brief) > marker.outcomes;

export const closePhaseRun = (
  workspace: string,
  marker: PhaseRunMarker,
): void =>
  writeFileSync(
    join(workspace, PHASE_RUN_FILE),
    `${JSON.stringify({ ...marker, closed: true })}\n`,
    'utf8',
  );

// Archives are named <name>[.<step>].<NNN>[<ext>]; the extension is never
// all digits, so the run is the last all-digit segment before it.
const ARCHIVE_RUN_PATTERN = /\.(\d{3,})(?:\.(?!\d+$)[^.]+)?$/;

const findHighestArchivedRun = (dir: string): number =>
  existsSync(dir)
    ? Math.max(
        0,
        ...readdirSync(dir, { withFileTypes: true }).map(entry =>
          entry.isDirectory()
            ? findHighestArchivedRun(join(dir, entry.name))
            : Number(entry.name.match(ARCHIVE_RUN_PATTERN)?.[1] ?? 0),
        ),
      )
    : 0;

const countPhaseOutcomes = (brief: ParsedBrief): number =>
  brief.sections.Decisions.filter(
    entry => parsePhaseOutcome(entry.choice) !== undefined,
  ).length;

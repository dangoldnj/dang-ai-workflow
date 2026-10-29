import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import {
  HISTORY_DIR,
  LAST_VALID_SNAPSHOT,
  PHASE_RUN_FILE,
  RUN_START_DIR,
  RUN_START_FILES_DIR,
  RUN_START_MANIFEST,
} from './constants.ts';

// Workflow scratch files (60-prep.md, 70-implement.md, 50-plan.md, ...) are
// overwritten as phases rerun. A passing phase precheck stages every eligible
// file in <workspace>/.run-start/files/, so the run's starting contents can be
// filed into history/ when the run ends. The manifest, written last, names the
// run the staged files belong to; a staging that failed part-way has none.
// brief.md is excluded: its history is protected by the validator snapshot
// and append-only rules. The phase-run marker is validator-owned state.
const EXCLUDED_FILES = new Set(['brief.md', LAST_VALID_SNAPSHOT, PHASE_RUN_FILE]);
const EXCLUDED_DIRS = new Set([HISTORY_DIR, RUN_START_DIR]);

// Paths are relative to the workspace and sorted.
export const listEligibleFiles = (workspace: string): string[] =>
  listFiles(workspace, '')
    .filter(path => !EXCLUDED_FILES.has(path))
    .sort();

export const stageRun = (workspace: string, run: number): void => {
  const stagingDir = join(workspace, RUN_START_DIR);
  const files = listEligibleFiles(workspace);

  rmSync(stagingDir, { recursive: true, force: true });
  mkdirSync(stagingDir, { recursive: true });

  for (const file of files) {
    const target = join(stagingDir, RUN_START_FILES_DIR, file);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(workspace, file), target);
  }

  writeFileSync(
    join(stagingDir, RUN_START_MANIFEST),
    `${JSON.stringify({ run })}\n`,
    'utf8',
  );
};

const listFiles = (workspace: string, dir: string): string[] =>
  readdirSync(join(workspace, dir), { withFileTypes: true }).flatMap(entry => {
    const path = dir === '' ? entry.name : join(dir, entry.name);

    if (entry.isDirectory()) {
      return dir === '' && EXCLUDED_DIRS.has(entry.name)
        ? []
        : listFiles(workspace, path);
    }

    return entry.isFile() ? [path] : [];
  });

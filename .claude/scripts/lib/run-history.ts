import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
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

// Files run N into history/: each staged file that the run changed or
// deleted is archived with its starting contents, once per file per run.
// Without a manifest naming run N there is nothing to file, as for a run
// started before staging existed or a staging that failed part-way.
// Returns the archived paths, relative to the workspace and sorted.
export const fileRun = (workspace: string, run: number): string[] => {
  const stagedDir = join(workspace, RUN_START_DIR, RUN_START_FILES_DIR);

  if (readManifestRun(workspace) !== run || !existsSync(stagedDir)) {
    return [];
  }

  return listFiles(stagedDir, '')
    .sort()
    .filter(file => {
      const staged = join(stagedDir, file);

      return (
        changedDuringRun(staged, join(workspace, file)) &&
        archive(staged, join(workspace, HISTORY_DIR, dirname(file)), file, run)
      );
    });
};

const readManifestRun = (workspace: string): unknown => {
  const path = join(workspace, RUN_START_DIR, RUN_START_MANIFEST);

  if (!existsSync(path)) {
    return undefined;
  }

  try {
    return JSON.parse(readFileSync(path, 'utf8'))?.run;
  } catch {
    return undefined;
  }
};

// A change to line endings alone is not a change.
const changedDuringRun = (staged: string, current: string): boolean =>
  !existsSync(current) ||
  normalizeLineEndings(readFileSync(current, 'utf8')) !==
    normalizeLineEndings(readFileSync(staged, 'utf8'));

const normalizeLineEndings = (contents: string): string =>
  contents.replace(/\r\n/g, '\n');

// Archives are named <name>[.<step>].<NNN><ext>, where NNN is the phase run.
// Any archive of the file for the run, whatever its label, means the run's
// starting contents are already filed.
const archive = (
  staged: string,
  archiveDir: string,
  file: string,
  run: number,
): boolean => {
  const extension = extname(file);
  const name = basename(file, extension);
  const archivePattern = new RegExp(
    `^${escapeRegExp(name)}(?:\\.[A-Za-z0-9_-]+)?\\.(\\d{3,})${escapeRegExp(extension)}$`,
  );

  if (
    existsSync(archiveDir) &&
    readdirSync(archiveDir, { withFileTypes: true }).some(
      entry => Number(entry.name.match(archivePattern)?.[1]) === run,
    )
  ) {
    return false;
  }

  const step = findStepLabel(readFileSync(staged, 'utf8'));
  const stem = step === undefined ? name : `${name}.${step}`;
  mkdirSync(archiveDir, { recursive: true });
  copyFileSync(
    staged,
    join(archiveDir, `${stem}.${String(run).padStart(3, '0')}${extension}`),
  );
  return true;
};

// 60-prep.md names its step with `Selected step: <id>` and 70-implement.md
// with `Step: <id>`. The label comes from the staged contents, so it always
// names the step those contents belong to.
const findStepLabel = (contents: string): string | undefined => {
  const step = contents.match(
    /^\s*(?:-\s*)?(?:Selected step|Step):\s*(.+?)\s*$/m,
  )?.[1];

  return step !== undefined && /^[A-Za-z0-9_-]+$/.test(step)
    ? step
    : undefined;
};

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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

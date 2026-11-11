import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseBrief } from './lib/parse-brief.ts';
import {
  closePhaseRun,
  isRunOutcomeRecorded,
  readPhaseRunMarker,
} from './lib/phase-run.ts';
import {
  buildBrief,
  makeWorkspace,
  outputsThrough,
  ranDecisionsThrough,
} from './test-support/brief-fixtures.ts';

const validatorPath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  'validate-brief.ts',
);

const PHASE_RUN = '.phase-run.json';
const RUN_START = '.run-start';

test('a passing precheck starts the run after the phase outcomes in Decisions', t => {
  const workspace = makeContextDoneWorkspace(t);

  const result = runValidator(workspace, '10-ask-questions');

  assert.equal(result.status, 0);
  assert.deepEqual(readPhaseRun(workspace), {
    run: 2,
    phase: '10-ask-questions',
    outcomes: 1,
  });
});

test('a first precheck starts after the highest run already archived', t => {
  const workspace = makeContextDoneWorkspace(t);
  mkdirSync(join(workspace, 'history', 'notes'), { recursive: true });
  writeFileSync(
    join(workspace, 'history', '70-implement.S1.003.md'),
    'Late write\n',
    'utf8',
  );
  writeFileSync(join(workspace, 'history', 'notes', 'a.004'), 'Notes\n', 'utf8');
  writeFileSync(join(workspace, 'history', 'notes', 'b.123.002'), 'B\n', 'utf8');

  const result = runValidator(workspace, '10-ask-questions');

  assert.equal(result.status, 0);
  assert.deepEqual(readPhaseRun(workspace), {
    run: 5,
    phase: '10-ask-questions',
    outcomes: 1,
  });
});

test('each passing precheck starts the next run', t => {
  const workspace = makeContextDoneWorkspace(t);

  runValidator(workspace, '10-ask-questions');
  const result = runValidator(workspace, '10-ask-questions');

  assert.equal(result.status, 0);
  assert.deepEqual(readPhaseRun(workspace), {
    run: 3,
    phase: '10-ask-questions',
    outcomes: 1,
  });
});

test('a failing precheck does not start a run', t => {
  const { dir } = makeWorkspace(t, { includeTask: false });

  const result = runValidator(dir, '00-context');

  assert.equal(result.status, 1);
  assert.equal(existsSync(join(dir, PHASE_RUN)), false);
});

test('validation, routing, and restore do not start or stage a run', t => {
  const workspace = makeContextDoneWorkspace(t);

  assert.equal(runValidator(workspace).status, 0);
  assert.equal(runValidator('--next', workspace).status, 0);
  assert.equal(runValidator('--restore', workspace).status, 0);

  assert.equal(existsSync(join(workspace, PHASE_RUN)), false);
  assert.equal(existsSync(join(workspace, RUN_START)), false);
});

test('a passing precheck stages the workspace for the run it starts', t => {
  const workspace = makeContextDoneWorkspace(t);

  const result = runValidator(workspace, '10-ask-questions');

  assert.equal(result.status, 0);
  assert.deepEqual(
    JSON.parse(readFileSync(join(workspace, RUN_START, 'run.json'), 'utf8')),
    { run: 2 },
  );
  assert.equal(
    readFileSync(join(workspace, RUN_START, 'files', 'task.md'), 'utf8'),
    'Task fixture.\n',
  );
});

test('a precheck fails without starting a run when staging fails', t => {
  if (process.platform === 'win32') {
    t.skip('directory permissions do not block deletion on Windows');
    return;
  }

  const workspace = makeContextDoneWorkspace(t);
  const stagedFiles = join(workspace, RUN_START, 'files');
  mkdirSync(stagedFiles, { recursive: true });
  writeFileSync(join(stagedFiles, 'task.md'), 'Earlier run\n', 'utf8');
  chmodSync(stagedFiles, 0o555);

  try {
    const result = runValidator(workspace, '10-ask-questions');

    assert.equal(result.status, 2);
    assert.match(result.stderr, /Failed to stage/);
    assert.equal(existsSync(join(workspace, PHASE_RUN)), false);
  } finally {
    chmodSync(stagedFiles, 0o755);
  }
});

test('a precheck fails when it cannot record the run', t => {
  const workspace = makeContextDoneWorkspace(t);
  mkdirSync(join(workspace, PHASE_RUN));

  const result = runValidator(workspace, '10-ask-questions');

  assert.equal(result.status, 2);
  assert.match(result.stderr, /Failed to record the phase run/);
});

test('a workspace without a marker has no phase run', t => {
  const workspace = makeContextDoneWorkspace(t);

  assert.equal(readPhaseRunMarker(workspace), undefined);
});

test('reading the marker keeps every field and rejects a bad run', t => {
  const workspace = makeContextDoneWorkspace(t);
  writePhaseRun(workspace, { run: 3, phase: '20-research', outcomes: 2 });

  assert.deepEqual(readPhaseRunMarker(workspace), {
    run: 3,
    phase: '20-research',
    outcomes: 2,
  });

  writePhaseRun(workspace, { run: 0, phase: '20-research' });
  assert.throws(() => readPhaseRunMarker(workspace));
});

test('a run outcome is recorded once the outcome count passes the marker', t => {
  const brief = parseBrief(join(makeContextDoneWorkspace(t), 'brief.md'));

  assert.equal(isRunOutcomeRecorded({ run: 2, outcomes: 1 }, brief), false);
  assert.equal(isRunOutcomeRecorded({ run: 2, outcomes: 0 }, brief), true);
  assert.equal(isRunOutcomeRecorded({ run: 2 }, brief), true);
});

test('closing a run keeps the rest of the marker', t => {
  const workspace = makeContextDoneWorkspace(t);

  closePhaseRun(workspace, { run: 2, phase: '10-ask-questions', outcomes: 1 });

  assert.deepEqual(readPhaseRun(workspace), {
    run: 2,
    phase: '10-ask-questions',
    outcomes: 1,
    closed: true,
  });
});

test('the next precheck files the run the previous precheck started', t => {
  const workspace = makeContextDoneWorkspace(t);
  assert.equal(runValidator(workspace, '10-ask-questions').status, 0);
  writeFileSync(join(workspace, '00-context.md'), 'Revised.\n', 'utf8');

  const result = runValidator(workspace, '10-ask-questions');

  assert.equal(result.status, 0);
  assert.deepEqual(listHistory(workspace), ['00-context.002.md']);
  assert.equal(
    readFileSync(join(workspace, 'history', '00-context.002.md'), 'utf8'),
    '00-context output.\n',
  );
  assert.equal((readPhaseRun(workspace) as { run: number }).run, 3);
});

test('a precheck after a legacy marker files nothing and starts the next run', t => {
  const workspace = makeContextDoneWorkspace(t);
  writePhaseRun(workspace, { run: 4, phase: '00-context' });
  writeFileSync(join(workspace, 'task.md'), 'Revised task.\n', 'utf8');

  const result = runValidator(workspace, '10-ask-questions');

  assert.equal(result.status, 0);
  assert.equal(existsSync(join(workspace, 'history')), false);
  assert.deepEqual(readPhaseRun(workspace), {
    run: 5,
    phase: '10-ask-questions',
    outcomes: 1,
  });
});

test('validation files and closes the run once its outcome is recorded', t => {
  const workspace = makeContextDoneWorkspace(t);
  assert.equal(runValidator(workspace, '10-ask-questions').status, 0);
  writeFileSync(join(workspace, '00-context.md'), 'Revised.\n', 'utf8');

  assert.equal(runValidator(workspace).status, 0);
  assert.equal(existsSync(join(workspace, 'history')), false);
  assert.equal(
    (readPhaseRun(workspace) as { closed?: boolean }).closed,
    undefined,
  );

  finishAskQuestionsRun(workspace);
  const result = runValidator(workspace);

  assert.equal(result.status, 0);
  assert.deepEqual(listHistory(workspace), ['00-context.002.md']);
  assert.deepEqual(readPhaseRun(workspace), {
    run: 2,
    phase: '10-ask-questions',
    outcomes: 1,
    closed: true,
  });
});

test('validation of an invalid brief files nothing', t => {
  const workspace = makeContextDoneWorkspace(t);
  assert.equal(runValidator(workspace, '10-ask-questions').status, 0);
  writeFileSync(join(workspace, '00-context.md'), 'Revised.\n', 'utf8');
  writeFileSync(
    join(workspace, 'brief.md'),
    buildBrief({
      frontmatter: { status: 'in-planning', current_phase: '10-ask-questions' },
      decisions: [
        '- [00-context] [ran] [Rewritten outcome]',
        '- [10-ask-questions] [ran] [Fixture phase outcome]',
      ],
    }),
    'utf8',
  );

  assert.equal(runValidator(workspace).status, 1);
  assert.equal(existsSync(join(workspace, 'history')), false);
  assert.equal(
    (readPhaseRun(workspace) as { closed?: boolean }).closed,
    undefined,
  );
});

test('the next precheck files writes made after the run closed, once each', t => {
  const workspace = makeContextDoneWorkspace(t);
  assert.equal(runValidator(workspace, '10-ask-questions').status, 0);
  writeFileSync(join(workspace, '00-context.md'), 'Revised.\n', 'utf8');
  finishAskQuestionsRun(workspace);
  assert.equal(runValidator(workspace).status, 0);
  writeFileSync(join(workspace, '00-context.md'), 'Revised again.\n', 'utf8');
  writeFileSync(join(workspace, 'task.md'), 'Late task edit.\n', 'utf8');

  const result = runValidator(workspace, '20-research');

  assert.equal(result.status, 0);
  assert.deepEqual(listHistory(workspace), ['00-context.002.md', 'task.002.md']);
  assert.equal(
    readFileSync(join(workspace, 'history', '00-context.002.md'), 'utf8'),
    '00-context output.\n',
  );
});

test('validation closes a legacy run without filing anything', t => {
  const workspace = makeContextDoneWorkspace(t);
  writePhaseRun(workspace, { run: 1, phase: '00-context' });
  writeFileSync(join(workspace, 'task.md'), 'Revised task.\n', 'utf8');

  assert.equal(runValidator(workspace).status, 0);

  assert.equal(existsSync(join(workspace, 'history')), false);
  assert.deepEqual(readPhaseRun(workspace), {
    run: 1,
    phase: '00-context',
    closed: true,
  });
});

test('routing and restore do not file or close a run', t => {
  const workspace = makeContextDoneWorkspace(t);
  assert.equal(runValidator(workspace, '10-ask-questions').status, 0);
  writeFileSync(join(workspace, '00-context.md'), 'Revised.\n', 'utf8');
  finishAskQuestionsRun(workspace);

  assert.equal(runValidator('--next', workspace).status, 0);
  assert.equal(runValidator('--restore', workspace).status, 0);

  assert.equal(existsSync(join(workspace, 'history')), false);
  assert.equal(
    (readPhaseRun(workspace) as { closed?: boolean }).closed,
    undefined,
  );
});

const finishAskQuestionsRun = (workspace: string): void => {
  writeFileSync(
    join(workspace, '10-ask-questions.md'),
    '10-ask-questions output.\n',
    'utf8',
  );
  writeFileSync(
    join(workspace, 'brief.md'),
    buildBrief({
      frontmatter: { status: 'in-planning', current_phase: '10-ask-questions' },
      decisions: ranDecisionsThrough('10-ask-questions'),
    }),
    'utf8',
  );
};

const writePhaseRun = (workspace: string, marker: object): void =>
  writeFileSync(
    join(workspace, PHASE_RUN),
    `${JSON.stringify(marker)}\n`,
    'utf8',
  );

const listHistory = (workspace: string): string[] =>
  readdirSync(join(workspace, 'history'), { withFileTypes: true })
    .map(entry => entry.name)
    .sort();

const runValidator = (...args: string[]) =>
  spawnSync(process.execPath, [validatorPath, ...args], { encoding: 'utf8' });

const readPhaseRun = (workspace: string): unknown =>
  JSON.parse(readFileSync(join(workspace, PHASE_RUN), 'utf8'));

const makeContextDoneWorkspace = (t: TestContext): string =>
  makeWorkspace(t, {
    frontmatter: { status: 'in-planning', current_phase: '00-context' },
    decisions: ranDecisionsThrough('00-context'),
    outputs: outputsThrough('00-context'),
  }).dir;

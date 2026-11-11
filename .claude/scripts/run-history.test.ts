import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileRun, listEligibleFiles, stageRun } from './lib/run-history.ts';
import { makeWorkspace } from './test-support/brief-fixtures.ts';

const STAGED = join('.run-start', 'files');
const MANIFEST = join('.run-start', 'run.json');

test('staging copies top-level and nested workspace files', t => {
  const { dir } = makeWorkspace(t, { outputs: { '50-plan.md': 'Plan\n' } });
  mkdirSync(join(dir, 'notes'));
  writeFileSync(join(dir, 'notes', 'a.md'), 'Notes\r\n', 'utf8');

  stageRun(dir, 3);

  assert.equal(readFileSync(join(dir, STAGED, '50-plan.md'), 'utf8'), 'Plan\n');
  assert.equal(readFileSync(join(dir, STAGED, 'task.md'), 'utf8'), 'Task fixture.\n');
  assert.equal(
    readFileSync(join(dir, STAGED, 'notes', 'a.md'), 'utf8'),
    'Notes\r\n',
  );
});

test('staging skips the brief, validator-owned files, history, and itself', t => {
  const { dir } = makeWorkspace(t);
  writeFileSync(join(dir, '.brief.last-valid.md'), 'Snapshot\n', 'utf8');
  writeFileSync(join(dir, '.phase-run.json'), '{"run":1}\n', 'utf8');
  mkdirSync(join(dir, 'history'));
  writeFileSync(join(dir, 'history', '60-prep.001.md'), 'Old\n', 'utf8');
  mkdirSync(join(dir, 'notes'));
  writeFileSync(join(dir, 'notes', 'brief.md'), 'Nested brief\n', 'utf8');

  stageRun(dir, 2);
  stageRun(dir, 3);

  assert.deepEqual(listEligibleFiles(dir), [join('notes', 'brief.md'), 'task.md']);
  assert.equal(existsSync(join(dir, STAGED, 'brief.md')), false);
  assert.equal(existsSync(join(dir, STAGED, '.brief.last-valid.md')), false);
  assert.equal(existsSync(join(dir, STAGED, '.phase-run.json')), false);
  assert.equal(existsSync(join(dir, STAGED, 'history')), false);
  assert.equal(existsSync(join(dir, STAGED, '.run-start')), false);
  assert.equal(existsSync(join(dir, STAGED, 'notes', 'brief.md')), true);
});

test('staging replaces the previous run and names the run in its manifest', t => {
  const { dir } = makeWorkspace(t, { outputs: { '60-prep.md': 'S1\n' } });
  stageRun(dir, 4);
  writeFileSync(join(dir, '60-prep.md'), 'S2\n', 'utf8');
  writeFileSync(join(dir, 'run.json'), 'Workspace file\n', 'utf8');
  writeFileSync(join(dir, STAGED, 'stale.md'), 'Stale\n', 'utf8');

  stageRun(dir, 5);

  assert.deepEqual(JSON.parse(readFileSync(join(dir, MANIFEST), 'utf8')), {
    run: 5,
  });
  assert.equal(readFileSync(join(dir, STAGED, '60-prep.md'), 'utf8'), 'S2\n');
  assert.equal(
    readFileSync(join(dir, STAGED, 'run.json'), 'utf8'),
    'Workspace file\n',
  );
  assert.equal(existsSync(join(dir, STAGED, 'stale.md')), false);
});

test('staging writes a manifest even when no file is eligible', t => {
  const { dir } = makeWorkspace(t, { includeTask: false });

  stageRun(dir, 1);

  assert.deepEqual(JSON.parse(readFileSync(join(dir, MANIFEST), 'utf8')), {
    run: 1,
  });
});

test('staging throws when the workspace cannot be read', t => {
  const { dir } = makeWorkspace(t);

  assert.throws(() => stageRun(join(dir, 'missing'), 1));
});

test('filing archives a changed file once with its starting contents', t => {
  const { dir } = makeWorkspace(t, { outputs: { '50-plan.md': 'Plan\n' } });
  stageRun(dir, 7);
  writeFileSync(join(dir, '50-plan.md'), 'Revised plan\n', 'utf8');

  assert.deepEqual(fileRun(dir, 7), ['50-plan.md']);
  writeFileSync(join(dir, '50-plan.md'), 'Revised again\n', 'utf8');
  assert.deepEqual(fileRun(dir, 7), []);

  assert.deepEqual(listHistory(dir), ['50-plan.007.md']);
  assert.equal(readFileSync(join(dir, 'history', '50-plan.007.md'), 'utf8'), 'Plan\n');
});

test('filing skips unchanged files, line-ending-only changes, and new files', t => {
  const { dir } = makeWorkspace(t, {
    outputs: { '50-plan.md': 'Plan\nSteps\n', '30-discuss.md': 'Discuss\n' },
  });
  stageRun(dir, 2);
  writeFileSync(join(dir, '50-plan.md'), 'Plan\r\nSteps\r\n', 'utf8');
  writeFileSync(join(dir, '60-prep.md'), 'Selected step: S1\n', 'utf8');

  assert.deepEqual(fileRun(dir, 2), []);
  assert.equal(existsSync(join(dir, 'history')), false);
});

test('filing archives a file deleted during the run', t => {
  const { dir } = makeWorkspace(t, { outputs: { '40-structure.md': 'Structure\n' } });
  stageRun(dir, 3);
  rmSync(join(dir, '40-structure.md'));

  assert.deepEqual(fileRun(dir, 3), ['40-structure.md']);
  assert.equal(
    readFileSync(join(dir, 'history', '40-structure.003.md'), 'utf8'),
    'Structure\n',
  );
});

test('filing labels archives with the step named in the staged contents', t => {
  const { dir } = makeWorkspace(t, {
    outputs: {
      '60-prep.md': '# 60-prep\n\nSelected step: B2\n',
      '70-implement.md': '# 70-implement\n\nStep: S4\n',
      '50-plan.md': '# 50-plan\n\nStep: not an id\n',
    },
  });
  stageRun(dir, 12);
  writeFileSync(join(dir, '60-prep.md'), 'Selected step: B3\n', 'utf8');
  writeFileSync(join(dir, '70-implement.md'), 'Step: S5\n', 'utf8');
  writeFileSync(join(dir, '50-plan.md'), 'Revised\n', 'utf8');

  fileRun(dir, 12);

  assert.deepEqual(listHistory(dir), [
    '50-plan.012.md',
    '60-prep.B2.012.md',
    '70-implement.S4.012.md',
  ]);
});

test('filing mirrors nested files under history', t => {
  const { dir } = makeWorkspace(t);
  mkdirSync(join(dir, 'notes'));
  writeFileSync(join(dir, 'notes', 'a.md'), 'Notes\n', 'utf8');
  stageRun(dir, 4);
  writeFileSync(join(dir, 'notes', 'a.md'), 'Changed\n', 'utf8');

  assert.deepEqual(fileRun(dir, 4), [join('notes', 'a.md')]);
  assert.equal(
    readFileSync(join(dir, 'history', 'notes', 'a.004.md'), 'utf8'),
    'Notes\n',
  );
});

test('an archive for the run under another label blocks a second one', t => {
  const { dir } = makeWorkspace(t, { outputs: { '60-prep.md': 'Selected step: S2\n' } });
  mkdirSync(join(dir, 'history'));
  writeFileSync(join(dir, 'history', '60-prep.S1.005.md'), 'Earlier\n', 'utf8');
  stageRun(dir, 5);
  writeFileSync(join(dir, '60-prep.md'), 'Selected step: S3\n', 'utf8');

  assert.deepEqual(fileRun(dir, 5), []);
  assert.deepEqual(listHistory(dir), ['60-prep.S1.005.md']);
});

test('filing archives nothing without a manifest for the run', t => {
  const { dir } = makeWorkspace(t, { outputs: { '50-plan.md': 'Plan\n' } });
  stageRun(dir, 6);
  writeFileSync(join(dir, '50-plan.md'), 'Revised\n', 'utf8');

  assert.deepEqual(fileRun(dir, 7), []);
  rmSync(join(dir, MANIFEST));
  assert.deepEqual(fileRun(dir, 6), []);
  assert.equal(existsSync(join(dir, 'history')), false);
});

test('filing archives nothing when no file was staged', t => {
  const { dir } = makeWorkspace(t, { includeTask: false });
  stageRun(dir, 1);

  assert.deepEqual(fileRun(dir, 1), []);
});

test('filing never archives the staging directory itself', t => {
  const { dir } = makeWorkspace(t);
  stageRun(dir, 8);
  writeFileSync(join(dir, 'task.md'), 'Changed task\n', 'utf8');

  assert.deepEqual(fileRun(dir, 8), ['task.md']);

  assert.deepEqual(listHistory(dir), ['task.008.md']);
  assert.equal(existsSync(join(dir, 'history', '.run-start')), false);
  assert.equal(existsSync(join(dir, 'history', 'run.008.json')), false);
});

const listHistory = (dir: string): string[] =>
  listEligibleFiles(join(dir, 'history'));

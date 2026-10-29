import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { listEligibleFiles, stageRun } from './lib/run-history.ts';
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

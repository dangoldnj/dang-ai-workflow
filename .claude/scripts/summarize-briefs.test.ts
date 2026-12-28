import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SHARED_ARTIFACT_TYPES } from './lib/brief-summary/constants.ts';
import { formatWorkspaceReport } from './lib/brief-summary/format.ts';
import {
  createWorkspaceReport,
  findProjects,
} from './lib/brief-summary/workspace.ts';
import { buildBrief } from './test-support/brief-fixtures.ts';

const SCRIPT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  'summarize-briefs.ts',
);

const createRoot = (t: TestContext): string => {
  const root = mkdtempSync(join(tmpdir(), 'summarize-briefs-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
};

const addBrief = (projectRoot: string, slug: string): void => {
  // A missing artifact folder is reported as a problem.
  for (const type of SHARED_ARTIFACT_TYPES) {
    mkdirSync(join(projectRoot, 'thoughts/shared', type), { recursive: true });
  }
  const workspace = join(projectRoot, 'thoughts/shared/work', slug);
  mkdirSync(workspace, { recursive: true });
  writeFileSync(
    join(workspace, 'brief.md'),
    buildBrief({ frontmatter: { slug } }),
    'utf8',
  );
};

// A file where the work directory should be makes the project unreadable.
const addBrokenProject = (projectRoot: string): void => {
  mkdirSync(join(projectRoot, 'thoughts/shared'), { recursive: true });
  writeFileSync(join(projectRoot, 'thoughts/shared/work'), '', 'utf8');
};

const runCli = (root: string, ...flags: string[]) =>
  spawnSync(process.execPath, [SCRIPT, '--root', root, ...flags], {
    encoding: 'utf8',
  });

test('project discovery finds only immediate sub-folders with a workflow', t => {
  const root = createRoot(t);
  addBrief(join(root, 'beta'), 'beta-task');
  addBrief(join(root, 'alpha'), 'alpha-task');
  addBrief(join(root, 'group/nested'), 'nested-task');
  mkdirSync(join(root, 'no-workflow'));

  assert.deepEqual(findProjects(root), ['alpha', 'beta']);
});

test('project discovery ignores sub-folders when the root is a project', t => {
  const root = createRoot(t);
  addBrief(root, 'root-task');
  addBrief(join(root, 'child'), 'child-task');

  assert.deepEqual(findProjects(root), []);
});

test('project discovery finds nothing in a missing folder', t => {
  assert.deepEqual(findProjects(join(createRoot(t), 'missing')), []);
});

test('an unreadable project is reported without hiding the others', t => {
  const root = createRoot(t);
  addBrokenProject(join(root, 'broken'));
  addBrief(join(root, 'healthy'), 'healthy-task');

  const { projects } = createWorkspaceReport(root, findProjects(root));

  assert.deepEqual(
    projects.map(({ project, report }) => [
      project,
      report.open.length,
      report.problems.length,
    ]),
    [
      ['broken', 0, 1],
      ['healthy', 1, 0],
    ],
  );
});

test('workspace text groups open briefs and totals by project', t => {
  const root = createRoot(t);
  addBrief(join(root, 'alpha'), 'alpha-task');
  mkdirSync(join(root, 'idle/thoughts/shared/work'), { recursive: true });
  const report = createWorkspaceReport(root, findProjects(root));

  const text = formatWorkspaceReport(report, false);

  assert.match(text, /^Workspace brief summary: 2 project\(s\)/);
  assert.match(text, /\nalpha:\n  - alpha-task \[/);
  assert.match(text, /\n  alpha: 1 open; 1 work brief\(s\)/);
  assert.match(text, /\n  idle: 0 open; 0 work brief\(s\)/);
  assert.equal(text.includes('=== alpha ==='), false);
  assert.match(formatWorkspaceReport(report, true), /=== alpha ===/);
});

test('CLI keeps the single-project JSON shape for a project root', t => {
  const root = createRoot(t);
  addBrief(root, 'root-task');

  const result = runCli(root, '--json');
  const report = JSON.parse(result.stdout);

  assert.equal(report.active[0].slug, 'root-task');
  assert.equal(report.projects, undefined);
});

test('CLI reports a parent folder and flags a broken project', t => {
  const root = createRoot(t);
  addBrokenProject(join(root, 'broken'));
  addBrief(join(root, 'healthy'), 'healthy-task');

  const result = runCli(root, '--json');

  assert.equal(result.status, 1);
  assert.deepEqual(
    JSON.parse(result.stdout).projects.map(
      ({ project }: { project: string }) => project,
    ),
    ['broken', 'healthy'],
  );
});

test('CLI fails when neither the root nor its sub-folders have a workflow', t => {
  const result = runCli(createRoot(t));

  assert.equal(result.status, 2);
  assert.match(result.stderr, /Expected readable thoughts\/shared\/work/);
});

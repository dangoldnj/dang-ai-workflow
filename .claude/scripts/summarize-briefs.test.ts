import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { TestContext } from 'node:test';
import { SHARED_ARTIFACT_TYPES } from './lib/brief-summary/constants.ts';
import {
  createWorkspaceReport,
  findProjects,
} from './lib/brief-summary/workspace.ts';
import { buildBrief } from './test-support/brief-fixtures.ts';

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

import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createBriefReport, errorMessage } from './collect.ts';
import { ACTIVE_WORK_ROOT } from './constants.ts';
import type { BriefReport, ProjectReport, WorkspaceReport } from './types.ts';

/**
 * Names the immediate sub-folders of a parent folder that hold their own
 * workflow. Empty when the root is itself a project, or holds none.
 */
export const findProjects = (root: string): string[] => {
  if (hasActiveWork(root) || !existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter(
      (entry) => entry.isDirectory() && hasActiveWork(resolve(root, entry.name)),
    )
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
};

export const createWorkspaceReport = (
  root: string,
  projects: string[],
): WorkspaceReport => ({
  projects: projects.map((project) => createProjectReport(root, project)),
});

const hasActiveWork = (root: string): boolean =>
  existsSync(resolve(root, ACTIVE_WORK_ROOT));

// One unreadable project must not hide the others.
const createProjectReport = (root: string, project: string): ProjectReport => {
  try {
    return { project, report: createBriefReport(resolve(root, project)) };
  } catch (error) {
    return { project, report: failedReport(errorMessage(error)) };
  }
};

const failedReport = (message: string): BriefReport => ({
  active: [],
  activeByStatus: {},
  open: [],
  shared: [],
  sharedByType: {},
  problems: [{ path: ACTIVE_WORK_ROOT, scope: 'directory', message }],
});

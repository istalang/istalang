/**
 * Tells the test files whether this run updates what they record (test/updating.ts): vitest's `-u`
 * reaches its own snapshots only, so this setup hands its choice to every worker, the one switch
 * between checking a recorded expectation and recording it.
 */

import type { TestProject } from 'vitest/node';

export function setup(project: TestProject): void {
  project.provide('updating', project.config.snapshotOptions.updateSnapshot === 'all');
}

/**
 * Real projects on disk for tests: each is a fresh temporary directory, removed after the test that
 * made it, or after the test file for one its tests share, so loading and the CLI are exercised
 * against the file system the way users meet them.
 */

import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach } from 'vitest';

const projects: string[] = [];
const sharedProjects: string[] = [];

/** Removes the projects of `made`. */
function removed(made: string[]): void {
  for (const root of made.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
}

afterEach(() => removed(projects));
afterAll(() => removed(sharedProjects));

/** A temporary directory holding `files`, by path relative to it; returns its absolute path. */
export function tempProject(files: Readonly<Record<string, string>>): string {
  return written(files, projects);
}

/** `tempProject`, kept until the test file is done: a project its tests share. */
export function sharedTempProject(files: Readonly<Record<string, string>>): string {
  return written(files, sharedProjects);
}

/** A temporary directory holding `files`, listed in `made` for removal. */
function written(files: Readonly<Record<string, string>>, made: string[]): string {
  const root = mkdtempSync(join(tmpdir(), 'ista-cli-'));
  made.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

/** A minute ago: an mtime long settled, which a kept reading of the disk asks for (`DiskReadings`). */
const longAgo = new Date(Date.now() - 60_000);

/** Writes `text` to `file`, its times set a minute back as a file long left alone has them. */
export function settledFile(file: string, text: string): string {
  writeFileSync(file, text);
  utimesSync(file, longAgo, longAgo);
  return file;
}

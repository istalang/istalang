/**
 * Real projects on disk for tests: each is a fresh temporary directory, removed after the test that
 * made it, or with the worker for one that module state shares across files (test/teardowns.ts), so
 * loading and the CLI are exercised against the file system the way users meet them.
 */

import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { whenTestDone, whenWorkerDone } from '../../test/teardowns.ts';

/** A temporary directory holding `files`, by path relative to it; returns its absolute path. */
export function tempProject(files: Readonly<Record<string, string>>): string {
  const root = written(files);
  whenTestDone(() => removed(root));
  return root;
}

/** `tempProject`, kept while the worker lives: a project module state shares across test files. */
export function sharedTempProject(files: Readonly<Record<string, string>>): string {
  const root = written(files);
  whenWorkerDone(() => removed(root));
  return root;
}

function removed(root: string): void {
  rmSync(root, { recursive: true, force: true });
}

/** A temporary directory holding `files`. */
function written(files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'ista-cli-'));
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

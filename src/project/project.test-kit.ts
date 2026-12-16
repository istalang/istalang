/**
 * Real projects on disk for tests: each is a fresh temporary directory, removed after the test that
 * made it (test/teardowns.ts), or by the global setup that wrote one for the whole run, so loading
 * and the CLI are exercised against the file system the way users meet them.
 */

import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { whenTestDone } from '../../test/teardowns.ts';

/** A temporary directory holding `files`, by path relative to it; returns its absolute path. */
export function tempProject(files: Readonly<Record<string, string>>): string {
  const root = writtenProject(files);
  whenTestDone(() => removedProject(root));
  return root;
}

/** Removes the project `writtenProject` wrote at `root`. */
export function removedProject(root: string): void {
  rmSync(root, { recursive: true, force: true });
}

/** A temporary directory holding `files`, kept until its writer removes it (`removedProject`). */
export function writtenProject(files: Readonly<Record<string, string>>): string {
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

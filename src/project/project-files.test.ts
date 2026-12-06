/**
 * Readings of the disk kept while what they read holds: computed once while every path is alike
 * and settled, again once one changes, whatever its mtime then says, and never kept while a path's
 * mtime is too recent to tell a change in the same timestamp tick.
 */

import { utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tempProject } from './project.test-kit.ts';
import { DiskReadings } from './project-files.ts';

/** A minute ago, long settled. */
const settled = new Date(Date.now() - 60_000);

/** A file holding `text`, its mtime settled. */
function settledFile(text: string): string {
  const file = join(tempProject({ 'a.ista': text }), 'a.ista');
  utimesSync(file, settled, settled);
  return file;
}

/** A reading of `file` by `readings`, counting how often it is computed in `computed`. */
function counted(readings: DiskReadings<string>, file: string, computed: { count: number }) {
  return readings.read(file, () => {
    computed.count += 1;
    return { value: String(computed.count), paths: [file] };
  });
}

describe('DiskReadings', () => {
  it('computes a reading once while its settled file is alike, and again once it changes', () => {
    const file = settledFile('fn a(): 1');
    const readings = new DiskReadings<string>(2);
    const computed = { count: 0 };
    counted(readings, file, computed);
    counted(readings, file, computed);
    expect(computed.count).toBe(1);
    // As long as the text before, its mtime set back: only its ctime tells the change.
    writeFileSync(file, 'fn a(): 2');
    utimesSync(file, settled, settled);
    expect(counted(readings, file, computed)).toBe('2');
  });

  it('keeps nothing read from a file changed too recently to tell another change in its tick', () => {
    const file = join(tempProject({ 'a.ista': 'fn a(): 1' }), 'a.ista');
    const readings = new DiskReadings<string>(2);
    const computed = { count: 0 };
    counted(readings, file, computed);
    counted(readings, file, computed);
    expect(computed.count).toBe(2);
  });

  it('keeps only the most recently read entries, as many as its limit', () => {
    const files = ['x', 'y', 'z'].map(settledFile);
    const readings = new DiskReadings<string>(2);
    const computed = { count: 0 };
    for (const file of [...files, files[2] ?? '', files[0] ?? '']) {
      counted(readings, file, computed);
    }
    // The first was dropped when the third came, so it is computed again; the third is kept.
    expect(computed.count).toBe(4);
  });
});

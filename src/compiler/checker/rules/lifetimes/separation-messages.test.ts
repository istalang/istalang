/**
 * Ownership messages lead to a fix (§7, §16): a possible cycle through a disposable (5725) suggests
 * typing a plain function parameter `sendable` or `inert`, and a value a wait may copy (5230) names
 * its other holder, once. They are read off the real FormBuilder library as bpms-app uses it,
 * copied with its author's workaround removed, since a plain program doesn't reach them.
 */

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { slowTestTimeout } from '../../../../../test/timeouts.ts';
import { ista } from '../../../../cli/cli.test-kit.ts';

const separationCode = /5725/u;
const sendableRemedy = /sendable/u;
const inertRemedy = /inert/u;
const extraHolderReport = /error 5230/gu;
const otherHolder = /while state behind a handle still holds it/u;

describe('the ownership messages, read off FormBuilder as a library shows them', () => {
  const examples = fileURLToPath(new URL('../../../../../examples/', import.meta.url));
  const roots: string[] = [];
  afterAll(() => {
    for (const root of roots) {
      rmSync(root, { recursive: true, force: true });
    }
  });

  /** `bpms-app` beside FormBuilder, its `forms.ista` rewritten by `edits`, checked in place. */
  function checkedWith(...edits: readonly (readonly [string, string])[]) {
    const root = mkdtempSync(join(tmpdir(), 'ista-p1-'));
    roots.push(root);
    cpSync(examples, root, {
      recursive: true,
      filter: (from) => !from.includes('node_modules'),
    });
    const forms = join(root, 'bpms-app/bpms/forms.ista');
    let text = readFileSync(forms, 'utf8');
    for (const [from, to] of edits) {
      if (!text.includes(from)) {
        throw new Error(`forms.ista no longer holds ${JSON.stringify(from)}: update this test`);
      }
      text = text.replaceAll(from, to);
    }
    writeFileSync(forms, text);
    return ista(join(root, 'bpms-app/bpms'), 'check', 'forms.ista');
  }

  it(
    'suggests sendable or inert where two plain function parameters may share',
    async () => {
      const run = await checkedWith(
        ['open: sendable fn', 'open: fn'],
        ['check: sendable live', 'check: live'],
      );
      expect(run.err + run.out).toMatch(separationCode);
      expect(run.err + run.out).toMatch(sendableRemedy);
      expect(run.err + run.out).toMatch(inertRemedy);
    },
    slowTestTimeout,
  );

  it(
    'names the other holder of a value a wait may copy, in one report',
    async () => {
      const run = await checkedWith([
        'clone(open(none).validate(value))',
        'open(none).validate(value)',
      ]);
      const output = run.err + run.out;
      expect(output.match(extraHolderReport)).toHaveLength(1);
      expect(output).toMatch(otherHolder);
    },
    slowTestTimeout,
  );
});

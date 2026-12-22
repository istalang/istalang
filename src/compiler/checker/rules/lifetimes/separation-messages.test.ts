/**
 * Ownership messages lead to a fix (§7, §16): a value a wait may copy (5230) names its other holder,
 * once. It is read off the real FormBuilder library as a host's library uses it
 * (test/forms-library), its `forms.ista` laid over the disk with the author's workaround removed,
 * since a plain program doesn't reach it. A separation's remedy (5725) is
 * analysis/unseen/separation.test.ts's: FormBuilder's `run` writes nothing after calling what it is
 * given, so it relies on no separation however its callers pass `open` and `check`.
 */

import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../../test/timeouts.ts';
import { isError } from '../../../../foundation/diagnostics/diagnostic.ts';
import { renderDiagnostics } from '../../../../foundation/diagnostics/render.ts';
import { loadProject } from '../../../../project/project.ts';
import { diskFiles, type ProjectFiles } from '../../../../project/project-files.ts';
import { testSideRunner } from '../../../../runtime/host/side-program.test-kit.ts';
import { diagnose } from '../../../compile.ts';

const extraHolderReport = /error 5230/gu;
const otherHolder = /while state behind a handle still holds it/u;

const library = fileURLToPath(new URL('../../../../../test/forms-library/', import.meta.url));
const forms = join(library, 'forms.ista');

/** The errors the library reports with its `forms.ista` rewritten by `edits`, laid over the disk. */
function errorsWith(...edits: readonly (readonly [string, string])[]): string {
  let text = diskFiles.read(forms);
  for (const [from, to] of edits) {
    if (!text.includes(from)) {
      throw new Error(`forms.ista no longer holds ${JSON.stringify(from)}: update this test`);
    }
    text = text.replaceAll(from, to);
  }
  const files: ProjectFiles = {
    isFile: diskFiles.isFile,
    read: (path) => (path === forms ? text : diskFiles.read(path)),
    resolvedPath: diskFiles.resolvedPath,
  };
  const { program } = loadProject(library, [forms], { sideRunner: testSideRunner, files });
  return renderDiagnostics(diagnose(program), isError).join('\n');
}

describe('the ownership messages, read off FormBuilder as a library shows them', () => {
  it('names the other holder of a value a wait may copy, in one report', {
    timeout: longTestTimeout,
  }, () => {
    const errors = errorsWith(['clone(open(none).validate(value))', 'open(none).validate(value)']);
    expect(errors.match(extraHolderReport)).toHaveLength(1);
    expect(errors).toMatch(otherHolder);
  });
});

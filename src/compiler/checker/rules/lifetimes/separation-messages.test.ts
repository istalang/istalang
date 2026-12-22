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

const uncloned = 'open(none).validate(value)';
const otherHolder = /while state behind a handle still holds it/u;

const library = fileURLToPath(new URL('../../../../../test/forms-library/', import.meta.url));
const forms = join(library, 'forms.ista');

/** The library's `forms.ista` with `from` rewritten as `to`. */
function formsWith(from: string, to: string): string {
  const text = diskFiles.read(forms);
  if (!text.includes(from)) {
    throw new Error(`forms.ista no longer holds ${JSON.stringify(from)}: update this test`);
  }
  return text.replaceAll(from, to);
}

/** The errors the library reports with `text` as its `forms.ista`, laid over the disk. */
function errorsWith(text: string): string {
  const files: ProjectFiles = {
    isFile: diskFiles.isFile,
    read: (path) => (path === forms ? text : diskFiles.read(path)),
    resolvedPath: diskFiles.resolvedPath,
  };
  const { program } = loadProject(library, [forms], { sideRunner: testSideRunner, files });
  return renderDiagnostics(diagnose(program), isError).join('\n');
}

describe('the ownership messages, read off FormBuilder as a library shows them', () => {
  // Made outside the test, which any throw would let pass as failing.
  const unclonedForms = formsWith(`clone(${uncloned})`, uncloned);
  const line = unclonedForms.slice(0, unclonedForms.indexOf(uncloned)).split('\n').length;
  // The report at the uncloned call alone: fixing B918 and B919 brings others elsewhere in the
  // library (docs/work/done/inferred-contexts/research/5230-through-closures), which must not
  // keep this failing.
  const reportThere = new RegExp(`forms\\.ista:${line}:\\d+: error 5230`, 'gu');

  // B918, B919: `validate` returns what it read through `tracked`, which calls its body inside a
  // closure, and reads it behind a struct of handles; the checker reports it there once both are
  // fixed, and this test goes red.
  it.fails('names the other holder of a value a wait may copy, in one report', {
    timeout: longTestTimeout,
  }, () => {
    const errors = errorsWith(unclonedForms);
    expect(errors.match(reportThere)).toHaveLength(1);
    expect(errors).toMatch(otherHolder);
  });
});

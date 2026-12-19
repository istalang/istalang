/**
 * Ownership messages lead to a fix (§7, §16): a possible cycle through a disposable (5725) suggests
 * typing a plain function parameter `sendable` or `inert`, and a value a wait may copy (5230) names
 * its other holder, once. They are read off the real FormBuilder library as a host's library uses it
 * (test/forms-library), its `forms.ista` laid over the disk with the author's workaround removed,
 * since a plain program doesn't reach them. 5725 needs a call handing a plain parameter on beside a closure, which
 * `forms.ista` no longer makes (its server checks are a defaulted parameter), so the test adds
 * the overload that did.
 */

import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../../test/timeouts.ts';
import { isError } from '../../../../foundation/diagnostics/diagnostic.ts';
import { renderDiagnostics } from '../../../../foundation/diagnostics/render.ts';
import { loadProject } from '../../../../project/project.ts';
import { diskFiles, type ProjectFiles } from '../../../../project/project-files.ts';
import { diagnose } from '../../../compile.ts';

const separationCode = /5725/u;
const sendableRemedy = /sendable/u;
const inertRemedy = /inert/u;
const extraHolderReport = /error 5230/gu;
const otherHolder = /while state behind a handle still holds it/u;

const library = fileURLToPath(new URL('../../../../../test/forms-library/', import.meta.url));
const forms = join(library, 'forms.ista');

/** A `run` handing its plain `open` on beside a closure of its own, which 5725 is read off. */
const forwardingRun = `# A form run with no server-only checks.
live async fn run<M: { [_]: FormNode }>(
  open: fn(Group<M>.Seen?) -> Built<M>
  esc input: Input<Group<M>.Seen>
) -> Output<Group<M>.Seen, Group<M>.Data>:
  await run(open, input) fn data: none

# A checked answer`;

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
  const { program } = loadProject(library, [forms], { files });
  return renderDiagnostics(diagnose(program), isError).join('\n');
}

describe('the ownership messages, read off FormBuilder as a library shows them', () => {
  it('suggests sendable or inert where two plain function parameters may share', {
    timeout: longTestTimeout,
  }, () => {
    const errors = errorsWith(
      ['open: sendable fn', 'open: fn'],
      ['check: sendable live', 'check: live'],
      [' = _unchecked\n', '\n'],
      ['# A checked answer', forwardingRun],
    );
    expect(errors).toMatch(separationCode);
    expect(errors).toMatch(sendableRemedy);
    expect(errors).toMatch(inertRemedy);
  });

  it('names the other holder of a value a wait may copy, in one report', {
    timeout: longTestTimeout,
  }, () => {
    const errors = errorsWith(['clone(open(none).validate(value))', 'open(none).validate(value)']);
    expect(errors.match(extraHolderReport)).toHaveLength(1);
    expect(errors).toMatch(otherHolder);
  });
});

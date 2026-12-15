/**
 * Lowering never fails on a program the checker accepts (docs/work/language-coverage/design.md §3):
 * every whole program compiles in the conformance runner, and here a checked module does too once
 * each top-level declaration holding an error is blanked out, so what's left of a module written to
 * be rejected is a program lowering must take. A remainder that reports errors of its own, through
 * what it no longer declares, or has no `main` to lower from, holds nothing.
 *
 * Blanking keeps every other declaration where it stood, so what's left reports at its own places.
 */

import { expect } from 'vitest';
import { stdProgramOf } from '../../../src/compiler/binder/bind.test-kit.ts';
import { compileProgram, diagnose, mainOf } from '../../../src/compiler/compile.ts';
import { idOf } from '../../../src/compiler/program/program.test-kit.ts';
import { extentIn } from '../../../src/compiler/syntax/tree/traversal.ts';
import { isError } from '../../../src/foundation/diagnostics/diagnostic.ts';
import { encloses, type Span } from '../../../src/foundation/text/span.ts';
import { conformanceModules, moduleKeyOf } from '../../conformance/harness/tree.ts';
import type { CheckedSubject } from '../../golden/subjects.ts';
import type { Check } from '../swept.ts';

function remainderLowers(_: undefined, { subject }: { readonly subject: CheckedSubject }) {
  const key = moduleKeyOf(subject.name);
  const remainder = withoutErrors(key, subject.text);
  const program = stdProgramOf({ ...conformanceModules, [key]: remainder }, undefined, [key]);
  const reportsErrors = [...diagnose(program).values()].some(({ diagnostics }) =>
    diagnostics.some(isError),
  );
  if (reportsErrors || mainOf(program, idOf(key)) === undefined) {
    return 0;
  }
  expect(compileProgram(program, idOf(key)).kind).toBe('compiled');
  return 1;
}

/** `text`, module `key`, with each top-level declaration holding one of its errors blanked out. */
function withoutErrors(key: string, text: string): string {
  const program = stdProgramOf({ ...conformanceModules, [key]: text }, undefined, [key]);
  const { tree } = program.modules.get(idOf(key)) ?? { tree: undefined };
  const errors = (diagnose(program).get(idOf(key))?.diagnostics ?? []).filter(isError);
  if (tree === undefined || errors.length === 0) {
    return text;
  }
  const holding = tree.root.items
    .map((item) => extentIn(tree, item))
    .filter((extent) => errors.some(({ span }) => encloses(extent, span)));
  return holding.reduce(blanked, text);
}

/** `text` with what `span` covers turned to spaces, its line breaks kept. */
function blanked(text: string, span: Span): string {
  const covered = text.slice(span.start, span.end).replaceAll(/[^\n]/gu, ' ');
  return text.slice(0, span.start) + covered + text.slice(span.end);
}

export const acceptedLowers: Check = { holds: { checked: remainderLowers } };

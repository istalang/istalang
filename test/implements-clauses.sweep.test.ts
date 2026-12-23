/**
 * An `implements` clause changes nothing but its own check (§8.2): over a sample of the conformance
 * tree's runnable files, a clause given to each top-level struct and enum, and the same text with
 * each clause blanked to spaces (so every other position stays put), report the same diagnostics
 * outside the clauses; where neither has errors, they build the same Definition, its fingerprints aside.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../src/compiler/binder/bind.test-kit.ts';
import { compileProgram, diagnoseModule } from '../src/compiler/compile.ts';
import { programModule } from '../src/compiler/program/modules.ts';
import { idOf } from '../src/compiler/program/program.test-kit.ts';
import { isNominalDeclaration } from '../src/compiler/syntax/declarations/associated-types.ts';
import { spanIn } from '../src/compiler/syntax/tree/positions.ts';
import { isError } from '../src/foundation/diagnostics/diagnostic.ts';
import { sampledByChapter } from './conformance/harness/sample.ts';
import { conformanceFiles } from './conformance/harness/tree.ts';
import { testDefinitionOf } from './main-runs.test-kit.ts';
import { longTestTimeout } from './timeouts.ts';

/** What a clause may name: traits a type meets or doesn't, a shape, and joins of them. */
const clauses = [
  'Sendable',
  'Inert',
  'Stringable',
  'Comparable',
  'Sendable & Stringable',
  'Default and Inert',
  '{ id: Int }',
];

/** Where a clause goes on each top-level struct's and enum's head: past its name and type parameters. */
function clauseOffsets(text: string): readonly number[] {
  const { tree } = programModule(stdProgramOf({ 'main.ista': text }), idOf('main.ista'));
  return tree.root.items.flatMap((item) => {
    if (!isNominalDeclaration(item)) {
      return [];
    }
    const last = item.typeParameters.at(-1);
    return last === undefined
      ? [spanIn(tree, item.name.span).end]
      : [text.indexOf('>', spanIn(tree, last.span).end) + 1];
  });
}

/** `text` with `written(clause)` after each head, and where each written clause stands. */
function withClauses(
  text: string,
  offsets: readonly number[],
  chosen: readonly string[],
  written: (clause: string) => string,
): { readonly text: string; readonly ranges: readonly (readonly [number, number])[] } {
  let result = '';
  let from = 0;
  const ranges: [number, number][] = [];
  for (const [index, offset] of offsets.entries()) {
    const clause = written(` implements ${chosen[index % chosen.length] ?? 'Sendable'}`);
    result += text.slice(from, offset);
    ranges.push([result.length, result.length + clause.length]);
    result += clause;
    from = offset;
  }
  return { text: result + text.slice(from), ranges };
}

const relativeImport = /from ["']\.\.?\//u;

/** The runnable files of the sample whose top-level structs or enums a clause may follow, alone. */
const subjects = sampledByChapter(conformanceFiles).filter(
  ({ kind, text }) =>
    kind !== 'checked' && !relativeImport.test(text) && clauseOffsets(text).length > 0,
);

/**
 * `built` with every fingerprint left out. Known issue (TODO.md, "a fingerprint covers an
 * `implements` clause"): one moves with a clause, which it shouldn't; pinned by
 * src/compiler/lowering/tables/keys/fingerprints.test.ts.
 */
function withoutFingerprints(built: unknown): unknown {
  if (Array.isArray(built)) {
    return built.map(withoutFingerprints);
  }
  return typeof built === 'object' &&
    built !== null &&
    Object.getPrototypeOf(built) === Object.prototype
    ? Object.fromEntries(
        Object.entries(built).flatMap(([key, value]) =>
          key === 'fingerprint' ? [] : [[key, withoutFingerprints(value)]],
        ),
      )
    : built;
}

/** What `text`, as `kind` runs, reports and builds. */
function outcomeOf(text: string, kind: 'whole' | 'suite' | 'checked') {
  const key = kind === 'suite' ? 'main.test.ista' : 'main.ista';
  const program = stdProgramOf({ [key]: text });
  const { diagnostics } = diagnoseModule(program, idOf(key));
  const built = () => {
    if (kind === 'suite') {
      return testDefinitionOf(text);
    }
    // What it reports is compared apart, over texts that differ in the clauses alone.
    const { diagnostics: _reported, ...compiled } = compileProgram(program, idOf(key));
    return compiled;
  };
  return { diagnostics, built };
}

describe('an implements clause', () => {
  it.each(subjects.map((file) => [file.name, file] as const))(
    'changes nothing else in %s',
    (_, file) => {
      const offsets = clauseOffsets(file.text);
      fc.assert(
        fc.property(
          fc.array(fc.constantFrom(...clauses), { minLength: 1, maxLength: 3 }),
          (chosen) => {
            const clause = withClauses(file.text, offsets, chosen, (written) => written);
            const blank = withClauses(file.text, offsets, chosen, (written) =>
              ' '.repeat(written.length),
            );
            const asserted = outcomeOf(clause.text, file.kind);
            const plain = outcomeOf(blank.text, file.kind);
            const inClause = ({ span }: { readonly span: { readonly start: number } }) =>
              clause.ranges.some(([start, end]) => span.start >= start && span.start < end);
            const others = asserted.diagnostics.filter((diagnostic) => !inClause(diagnostic));
            // A program with errors, a clause's among them, builds nothing to compare.
            const builds = !asserted.diagnostics.some(isError);
            expect({
              diagnostics: others,
              built: builds ? withoutFingerprints(asserted.built()) : 'refused',
            }).toEqual({
              diagnostics: plain.diagnostics,
              built: builds ? withoutFingerprints(plain.built()) : 'refused',
            });
          },
        ),
        { numRuns: 1 },
      );
    },
    longTestTimeout,
  );
});

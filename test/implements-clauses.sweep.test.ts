/**
 * An `implements` clause changes nothing but its own check (§8.2): over a sample of the conformance
 * tree's runnable files, a clause given to each top-level struct and enum, and the same text with
 * each clause blanked to spaces (so every other position stays put), report the same diagnostics
 * outside the clauses; where no clause reports, they build the same Definition.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../src/compiler/binder/bind.test-kit.ts';
import { compileProgram, diagnoseModule } from '../src/compiler/compile.ts';
import { idOf } from '../src/compiler/program/program.test-kit.ts';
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

/** A head a clause may follow: a struct's or an enum's, at a line's start, its name and `<…>`. */
const headPattern = /^(?:export )?(?:shared |extern (?:\w+ )?)?(?:struct|enum) \w+/gmu;

/** Where a clause goes after each head of `text`: past its name and its type parameters. */
function clauseOffsets(text: string): readonly number[] {
  return [...text.matchAll(headPattern)].map((match) =>
    pastTypeParameters(text, match.index + match[0].length),
  );
}

const bracketDepths: Readonly<Record<string, number>> = { '<': 1, '>': -1 };

/** `offset`, or past the balanced `<…>` starting there. */
function pastTypeParameters(text: string, offset: number): number {
  if (text[offset] !== '<') {
    return offset;
  }
  let depth = 0;
  for (const [at, character] of [...text.slice(offset)].entries()) {
    depth += bracketDepths[character] ?? 0;
    if (depth === 0) {
      return offset + at + 1;
    }
  }
  return offset;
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

const relativeImport = /from "\.\.?\//u;

/** The runnable files of the sample whose top-level structs or enums a clause may follow, alone. */
const subjects = sampledByChapter(conformanceFiles).filter(
  ({ kind, text }) =>
    kind !== 'checked' && !relativeImport.test(text) && clauseOffsets(text).length > 0,
);

/** What `text`, as `kind` runs, reports and builds. */
function outcomeOf(text: string, kind: 'whole' | 'suite' | 'checked') {
  const key = kind === 'suite' ? 'main.test.ista' : 'main.ista';
  const program = stdProgramOf({ [key]: text });
  const { diagnostics } = diagnoseModule(program, idOf(key));
  const built = () =>
    kind === 'suite' ? testDefinitionOf(text) : compileProgram(program, idOf(key));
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
            // A clause that reports fails the build it would otherwise make alike.
            const builds = others.length === asserted.diagnostics.length;
            expect({ diagnostics: others, built: builds ? asserted.built() : 'refused' }).toEqual({
              diagnostics: plain.diagnostics,
              built: builds ? plain.built() : 'refused',
            });
          },
        ),
        { numRuns: 1 },
      );
    },
    longTestTimeout,
  );
});

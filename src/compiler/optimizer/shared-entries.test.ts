/**
 * Sharing optimized entries across programs (shared-entries.ts) is sound only because optimizing
 * commutes with renumbering what an entry refers to: held as a property over compiled programs'
 * entries, the std's they reach included, under random renumberings of every table. And the shared
 * optimizer gives what optimizing each entry alone gives, whichever program asked first.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { liveMain, runtimeImport } from '../../../test/main-runs.test-kit.ts';
import { type Renumbering, renumbered } from '../../definition/references.ts';
import { codeFunction } from '../../definition/tables/functions.ts';
import type { Definition } from '../../definition/tables/index.ts';
import { withReferencedConstants } from '../../definition/tables/referenced-constants.ts';
import { type RunType, runType } from '../../definition/tables/types.ts';
import { stdProgramOf } from '../binder/bind.test-kit.ts';
import { checkProgram } from '../checker/wiring/program/program-checking.ts';
import { diagnose, mainOf } from '../compile.ts';
import { lowerStarts } from '../lowering/lower.ts';
import { idOf } from '../program/program.test-kit.ts';
import { optimize, optimizedEntry } from './index.ts';

/** Programs reaching loops, closures, generics, waits, maps, enums and disposables. */
const sources = [
  [
    'fn mix(n: Int) -> Int:',
    '  let total = 0',
    '  let i = 0',
    '  while i < n:',
    '    total = (total + i * i) % 7',
    '    i += 1',
    '  total',
    '',
    'live async fn main() -> Int: mix(10)',
  ],
  [
    'struct Box<T> { value: T }',
    'fn wrap<T>(value: T) -> Box<T>: Box{value: value}',
    'enum Shape { Circle(r: Int), Square(side: Int) }',
    'fn area(shape: Shape) -> Int:',
    '  match shape:',
    '    case Circle(r): r * r * 3',
    '    case Square(side): side * side',
    '',
    'live async fn main() -> Int:',
    '  const boxes = [wrap(Circle(2)), wrap(Square(3))]',
    '  const scale = fn(n: Int) -> Int: n * 2',
    '  let total = 0',
    '  for each in boxes:',
    '    total += scale(area(each.value))',
    '  const counts = ["a": 1, "b": 2]',
    '  total + counts.size()',
  ],
  [
    runtimeImport,
    'shared struct Lease:',
    '  name: String',
    '  log: Shared<Array<String>>',
    '',
    'fn dispose(self: Lease):',
    '  self->log->value.push(self->name)',
    '',
    'ista async fn step(n: Int) -> Int:',
    '  const log = new Shared<Array<String>>{value: []}',
    '  if true:',
    '    const lease = new Lease{name: `step ${n}`, log}',
    '  await runtime.commit()',
    '  n + log->value.length()',
    '',
    liveMain('Int', { call: 'step(3)' }),
  ],
].map((lines) => lines.join('\n'));

/** `source`'s program as lowering gives it, before the optimizer. */
function lowered(source: string): Definition {
  const program = stdProgramOf({ main: source });
  const checker = checkProgram(program);
  const errors = [...diagnose(program).values()].flatMap(({ diagnostics }) => diagnostics);
  const main = mainOf(program, idOf('main'));
  if (errors.length > 0 || main === undefined) {
    throw new Error(
      `${source}\ndoesn't compile: ${errors.map(({ message }) => message).join('; ')}`,
    );
  }
  return lowerStarts(checker, main).definition;
}

const definitions = sources.map(lowered);

/** Every code entry of `definitions`, with the run types of its program. */
const entries = definitions.flatMap((definition) => {
  const { types } = definition;
  return definition.functions.flatMap((entry) =>
    entry.kind === 'code' ? [{ entry, types, definition }] : [],
  );
});

/** A permutation of `0 … size - 1`, as a renumbering of a table that long. */
function permutation(size: number): fc.Arbitrary<readonly number[]> {
  const ids = Array.from({ length: size }, (_, at) => at);
  return fc.shuffledSubarray(ids, { minLength: size, maxLength: size });
}

/** `types` renumbered by `renumbering`, each standing at its new number. */
function movedTypes(
  types: readonly RunType[],
  moves: readonly number[],
  renumbering: Renumbering,
): readonly RunType[] {
  const moved: RunType[] = [];
  types.forEach((type, at) => {
    moved[moves[at] ?? at] = renumbered(runType, type, renumbering);
  });
  return moved;
}

const subjects = fc.constantFrom(...entries).chain((subject) => {
  const { definition } = subject;
  return fc.record({
    subject: fc.constant(subject),
    functions: permutation(definition.functions.length),
    types: permutation(definition.types.length),
    constants: permutation(definition.constants.length),
    modules: permutation(definition.modules.length),
    dictionaries: permutation(definition.dictionaries.length),
  });
});

describe('optimized entries shared across programs', () => {
  it('rest on optimizing commuting with renumbering every table', () => {
    fc.assert(
      fc.property(subjects, ({ subject, functions, types, constants, modules, dictionaries }) => {
        const by = (moves: readonly number[]) => (id: number) => moves[id] ?? id;
        const renumbering: Renumbering = {
          function: by(functions),
          type: by(types),
          constant: by(constants),
          module: by(modules),
          dictionary: by(dictionaries),
        };
        const moved = renumbered(codeFunction, subject.entry, renumbering);
        const optimizedMoved = optimizedEntry(moved, movedTypes(subject.types, types, renumbering));
        const movedOptimized = renumbered(
          codeFunction,
          optimizedEntry(subject.entry, subject.types),
          renumbering,
        );
        expect(optimizedMoved).toEqual(movedOptimized);
      }),
    );
  });

  it('give what optimizing each entry alone gives, whichever program asked first', () => {
    for (const definition of [...definitions, ...definitions.toReversed()]) {
      const { types } = definition;
      const alone = definition.functions.map((entry) =>
        entry.kind === 'code' ? optimizedEntry(entry, types) : entry,
      );
      // `optimize` also lets go of the constants no optimized entry reads any more.
      const pruned = withReferencedConstants({ ...definition, functions: alone });
      expect(optimize(definition).functions).toEqual(pruned.functions);
    }
  });
});

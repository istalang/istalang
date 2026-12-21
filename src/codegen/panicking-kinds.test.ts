/**
 * Each kind of instruction that may panic (definition/instructions/effects.ts `mayPanic`), panicking
 * in an emitted entry where a register owns a counted value: the entry's catch hands that value to
 * `unwound`, so a termination's unwinding lets go of it. The run's helpers are stubs here, the
 * kind's own throwing, since most of these panic only past a limit of the host or a check no
 * program reaches while a termination unwinds (terminated-unwinding.test.ts runs those it can).
 */

import { describe, expect, it } from 'vitest';
import { codeEntry } from '../definition/definition.test-kit.ts';
import { mayPanic } from '../definition/instructions/effects.ts';
import { type Instruction, instruction } from '../definition/instructions/instruction.ts';
import type { Place } from '../definition/instructions/places.ts';
import type { CodeFunction } from '../definition/tables/functions.ts';
import { emitEntry } from './entry.ts';

type RegisterEntry = CodeFunction['registers'][number];
const unit = { kind: 'primitive', name: 'Unit' } as const;
const counted: RegisterEntry = { type: { kind: 'tuple', elements: [unit] }, borrowed: false };
const plain: RegisterEntry = { type: unit, borrowed: false };
const lent: RegisterEntry = { type: { kind: 'reference', to: unit }, borrowed: true };

/** r1 owns a counted value; r2 is written; r3 and r4 are read; r5 is a lend's. */
const registers: CodeFunction['registers'] = [plain, counted, counted, counted, counted, lent];

const place: Place = { root: { kind: 'cell', register: 3 }, path: [] };

/** Each kind that may panic, as one instruction, and the run's helper its line throws from. */
const kinds: readonly (readonly [Instruction, string])[] = [
  [{ kind: 'array', dst: 2, elements: [{ value: 3, spread: true }] }, 'items'],
  [{ kind: 'map', dst: 2, entries: [{ kind: 'spread', value: 3 }] }, 'entries'],
  [{ kind: 'append', dst: 2, collection: 3, item: 4 }, 'append'],
  [{ kind: 'primitive', dst: 2, op: 'intRemainder', operands: [3, 4] }, 'nonZero'],
  [{ kind: 'load', dst: 2, place }, 'load'],
  [{ kind: 'store', place, value: 4 }, 'storeCell'],
  [{ kind: 'reference', dst: 5, place }, 'reference'],
  [{ kind: 'lend', into: 5, place }, 'lend'],
  [{ kind: 'endLend', reference: 5 }, 'endLend'],
  [{ kind: 'call', dst: 2, callee: { kind: 'value', register: 3 }, arguments: [] }, 'callValue0'],
  [{ kind: 'rebound', dst: 2, arguments: [], landing: 2 }, 'rebound'],
  [{ kind: 'contextConstant', dst: 2, name: 'seen', target: 2 }, 'contextConstant'],
  [{ kind: 'makeContextConstant', name: 'seen', value: 4 }, 'makeContextConstant'],
];

/** The helpers an emitted entry calls, by name, each doing nothing but `throwing`, which throws. */
function helpers(throwing: string, unwound: unknown[][]): Record<string, unknown> {
  const quiet = () => undefined;
  const named: Record<string, unknown> = {
    hold: quiet,
    letGo: quiet,
    tuple: () => ({ built: true }),
    unwound: (_: unknown, ...values: unknown[]) => {
      unwound.push(values);
    },
    unreachableHere: () => new Error('unreachable'),
    startsHere: () => false,
    fuel: { left: Number.POSITIVE_INFINITY, ranOut: quiet },
    // biome-ignore lint/style/useNamingConvention: the name emitted code reads (emit.ts).
    NOT_REBOUND: Symbol('none'),
  };
  for (const name of [
    'items',
    'entries',
    'array',
    'mapOf',
    'append',
    'nonZero',
    'load',
    'storeCell',
    'reference',
    'lend',
    'endLend',
    'callValue0',
    'rebound',
    'contextConstant',
    'makeContextConstant',
  ]) {
    named[name] = quiet;
  }
  named[throwing] = () => {
    throw new Error(`${throwing} panics`);
  };
  return named;
}

/**
 * What `kind`'s line throws, and what `unwound` was handed as it does, r1 owning a value built
 * before it.
 */
function unwoundAt(
  kind: Instruction,
  throwing: string,
): { readonly thrown: unknown; readonly unwound: unknown[][] } {
  const entry = codeEntry(registers, [
    { kind: 'tuple', dst: 1, elements: [] },
    kind,
    { kind: 'letGo', registers: [1] },
    { kind: 'return', value: 0, releasing: [] },
  ]);
  const { lines } = emitEntry({
    naming: 'indexed',
    index: 0,
    entry,
    functions: [entry],
    types: [],
    constants: [],
    dictionaries: [],
    onFrames: false,
    typesCells: false,
  });
  const unwound: unknown[][] = [];
  const named = helpers(throwing, unwound);
  const run = new Function(...Object.keys(named), `${lines.join('\n')}\nreturn f0;`)(
    ...Object.values(named),
  ) as () => unknown;
  let thrown: unknown;
  try {
    run();
  } catch (error) {
    thrown = error;
  }
  return { thrown, unwound };
}

describe('an instruction that may panic, panicking', () => {
  it('is one of each kind the effect table says may panic', () => {
    const entry = codeEntry(registers, []);
    const panicking = instruction.options
      .map((option) => option.shape.kind.value)
      // A row reads only its own fields, which a kind alone leaves absent, but for a park's keeps.
      .filter((kind) => mayPanic(entry, { kind, keeps: [] } as unknown as Instruction));
    expect(new Set(kinds.map(([kind]) => kind.kind))).toEqual(new Set(panicking));
  });

  it.each(kinds.map(([kind, throwing]) => [kind.kind, kind, throwing] as const))(
    '%s hands the catch what a register owns there',
    (_, kind, throwing) => {
      const { thrown, unwound } = unwoundAt(kind, throwing);
      expect(thrown).toEqual(new Error(`${throwing} panics`));
      expect(unwound).toEqual([expect.arrayContaining([{ built: true }])]);
    },
  );
});

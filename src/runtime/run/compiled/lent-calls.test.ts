/**
 * Lends through compiled code (proposal 25B, rule 7; K6): a program is compiled, then its `helper`
 * and `bump` entries are rewritten by hand to lend an element of `[[1], [2], [3]]` to a call, since
 * no compiler emits a lend before lowering does (P3b). What runs is codegen's `lend`/`endLend`, the
 * element steps of `load`/`store`, the verifier's acceptance and the run's checks, together.
 *
 * - A nested lend, where asked, writes 7 through a lend of the lent array's first element after `bump`.
 * - `helper` makes the rows in a cell, lends the element at `key` to `bump(items, all)` (which
 *   writes `item` through `items`, as `act` says), and answers `rows[0][0]·100 + rows[1][0]·10 +
 *   rows[2][0]`, plus `kept[1][0]·1000` where `share` has a second holder of the rows.
 * - `bump`'s acts: a write through the lend, a write to another element through the rows' own
 *   reference (the write a checker missed), and a write past the lent array's end.
 */

import { describe, expect, it } from 'vitest';
import { mainDefinition } from '../../../compiler/compile.test-kit.ts';
import { encodeDefinition } from '../../../definition/definition.ts';
import type { Instruction } from '../../../definition/instructions/instruction.ts';
import type { Place } from '../../../definition/instructions/places.ts';
import type { CodeFunction } from '../../../definition/tables/functions.ts';
import type { Definition } from '../../../definition/tables/index.ts';
import type { TypeReference } from '../../../definition/tables/types.ts';
import { validationIssues } from '../../../definition/validation/index.ts';
import type { CompositeValue } from '../../../definition/values/values.ts';
import { startToEnd, testRuntime } from '../../runtime.test-kit.ts';
import { lentPlaceChanged } from '../holders/lifetimes/lends.ts';

const skeleton = `import * as runtime from '/std/runtime'
fn bump(items: &Array<Int>, all: &Array<Array<Int>>) -> Int:
  0
fn helper() -> Int:
  let rows = [[1], [2], [3]]
  let row = [1]
  bump(&row, &rows)
live async fn main() -> Int: await runtime.run(runtime.id()) _main()
ista async fn _main() -> Int: helper()
`;

/** What `bump` does with its two references. */
type Act = 'write' | 'missed' | 'past the end';

interface Scenario {
  /** The element of the rows lent. */
  readonly key: bigint;
  readonly act: Act;
  /** Whether a second holder keeps the rows, so the lend's write must copy what it holds. */
  readonly share?: boolean;
  /** Whether `helper` lends the element's own element on to a call that writes through it. */
  readonly nested?: boolean;
}

const item = 9n;

/** The registers and instructions an entry is written with, and the constants they name. */
class Writer {
  readonly registers: CodeFunction['registers'][number][];
  readonly instructions: Instruction[] = [];
  readonly #constants: unknown[];
  readonly #owned = new Set<number>();

  constructor(registers: CodeFunction['registers'], constants: unknown[]) {
    this.registers = [...registers];
    this.#constants = constants;
  }

  register(type: TypeReference, borrowed = false): number {
    this.registers.push({ type, borrowed });
    const at = this.registers.length - 1;
    if (!borrowed) {
      this.#owned.add(at);
    }
    return at;
  }

  /** Lets go of `registers` now: the return releases none of them again. */
  letGo(...registers: number[]): void {
    this.emit({ kind: 'letGo', registers });
    for (const each of registers) {
      this.#owned.delete(each);
    }
  }

  /** Returns `value`, releasing every register that still owns something. */
  returns(value: number): void {
    this.emit({
      kind: 'return',
      value,
      releasing: [...this.#owned].filter((each) => each !== value),
    });
  }

  emit(...instructions: Instruction[]): void {
    this.instructions.push(...instructions);
  }

  /** A register holding the `Int` `value`. */
  int(value: bigint): number {
    const dst = this.register(int);
    this.#constants.push(value);
    this.emit({ kind: 'constant', dst, constant: this.#constants.length - 1 });
    return dst;
  }
}

const int = { kind: 'primitive', name: 'Int' } as const;

function replaced(entry: CodeFunction, written: Writer): CodeFunction {
  return {
    ...entry,
    registers: written.registers,
    instructions: written.instructions,
    spans: written.instructions.map(() => ({ start: 0, end: 0 })),
  };
}

/** The compiled program with `helper` and `bump` written as `scenario` says. */
function programOf({ key, act, share = false, nested = false }: Scenario): Definition {
  const compiled = mainDefinition(skeleton);
  const constants = [...compiled.constants];
  const functions = [...compiled.functions];
  const at = (name: string) =>
    functions.findLastIndex((entry) => entry.kind === 'code' && entry.name === name);
  const [bumpAt, helperAt] = [at('/pkg/main.bump'), at('/pkg/main.helper')];
  const bump = functions[bumpAt] as CodeFunction;
  const helper = functions[helperAt] as CodeFunction;
  const [items, all] = bump.registers.map(({ type }) => type);
  if (items?.kind !== 'reference' || all?.kind !== 'reference') {
    throw new Error('The skeleton lost its references.');
  }
  const cell = compiled.types.findIndex(
    (type) =>
      type.kind === 'extern' &&
      type.role === 'cell' &&
      JSON.stringify(type.arguments) === JSON.stringify([all.to]),
  );

  const inBump = new Writer(bump.registers, constants);
  const [first, second] = [inBump.int(0n), inBump.int(item)];
  const element = (reference: number, step: number): Place => ({
    root: { kind: 'reference', register: reference },
    path: [{ kind: 'element', key: step }],
  });
  if (act === 'write') {
    inBump.emit({ kind: 'store', place: element(0, first), value: second });
  } else if (act === 'past the end') {
    inBump.emit({ kind: 'store', place: element(0, inBump.int(5n)), value: second });
  } else {
    const whole = inBump.register(items.to);
    inBump.emit(
      { kind: 'array', dst: whole, elements: [{ value: second, spread: false }] },
      { kind: 'store', place: element(1, first), value: whole },
    );
  }
  inBump.returns(inBump.int(0n));
  functions[bumpAt] = replaced(bump, inBump);

  const inHelper = new Writer([], constants);
  const rowsType = all.to;
  const rows = inHelper.register(rowsType);
  const pieces = [1n, 2n, 3n].map((each) => {
    const value = inHelper.int(each);
    const row = inHelper.register(items.to);
    inHelper.emit({ kind: 'array', dst: row, elements: [{ value, spread: false }] });
    return { value, row };
  });
  inHelper.emit({
    kind: 'array',
    dst: rows,
    elements: pieces.map(({ row }) => ({ value: row, spread: false })),
  });
  const kept = inHelper.register(rowsType);
  if (share) {
    inHelper.emit({ kind: 'copy', dst: kept, src: rows });
  }
  const held = inHelper.register({ kind: 'named', type: cell });
  inHelper.emit({ kind: 'newCell', dst: held, value: rows });
  inHelper.letGo(rows, ...pieces.flatMap(({ value, row }) => [row, value]));
  const at0 = inHelper.int(0n);
  const lentKey = inHelper.int(key);
  const root = { kind: 'cell', register: held } as const;
  const lent = inHelper.register(items, true);
  const whole = inHelper.register(all, true);
  inHelper.emit(
    { kind: 'lend', into: lent, place: { root, path: [{ kind: 'element', key: lentKey }] } },
    { kind: 'reference', dst: whole, place: { root, path: [] } },
  );
  const called = inHelper.register(int);
  inHelper.emit({
    kind: 'call',
    dst: called,
    callee: { kind: 'entry', function: bumpAt },
    arguments: [
      { kind: 'value', register: lent },
      { kind: 'value', register: whole },
    ],
  });
  if (nested) {
    const inner = inHelper.register({ kind: 'reference', to: int }, true);
    inHelper.emit(
      { kind: 'lend', into: inner, place: element(lent, at0) },
      {
        kind: 'store',
        place: { root: { kind: 'reference', register: inner }, path: [] },
        value: inHelper.int(7n),
      },
      { kind: 'endLend', reference: inner },
    );
  }
  inHelper.emit({ kind: 'endLend', reference: lent });
  const read = (from: typeof root | { kind: 'register'; register: number }, row: number) => {
    const dst = inHelper.register(int);
    inHelper.emit({
      kind: 'load',
      dst,
      place: {
        root: from,
        path: [
          { kind: 'element', key: inHelper.int(BigInt(row)) },
          { kind: 'element', key: at0 },
        ],
      },
    });
    return dst;
  };
  const weigh = (value: number, weight: bigint) => {
    const dst = inHelper.register(int);
    inHelper.emit({
      kind: 'primitive',
      dst,
      op: 'intMultiply',
      operands: [value, inHelper.int(weight)],
    });
    return dst;
  };
  const total = [weigh(read(root, 0), 100n), weigh(read(root, 1), 10n), read(root, 2)];
  if (share) {
    total.push(weigh(read({ kind: 'register', register: kept }, 1), 1000n));
  }
  const sum = total.reduce((so, each) => {
    const dst = inHelper.register(int);
    inHelper.emit({ kind: 'primitive', dst, op: 'intAdd', operands: [so, each] });
    return dst;
  });
  inHelper.returns(sum);
  functions[helperAt] = replaced(helper, inHelper);
  return { ...compiled, constants: constants as Definition['constants'], functions };
}

/** How `scenario` ends, and the nodes its writes copied. */
async function ran(scenario: Scenario) {
  const definition = programOf(scenario);
  if (validationIssues(definition).length > 0) {
    throw new Error(
      `The hand-written program breaks the verifier: ${validationIssues(definition).join('; ')}`,
    );
  }
  const copied: CompositeValue[] = [];
  const test = testRuntime({
    writes: { copiesEveryWrite: false, copied: (node) => copied.push(node) },
  });
  const state = await startToEnd(test, encodeDefinition(definition));
  return { state, copied: copied.length };
}

describe('an element lent to a call', () => {
  it('is written in place by the call', async () => {
    expect(await ran({ key: 1n, act: 'write' })).toEqual({
      state: { kind: 'finished', outcome: '193' },
      copied: 0,
    });
  });

  it('is written in a copy where another holder shares the rows, which keeps its own', async () => {
    const { state, copied } = await ran({ key: 1n, act: 'write', share: true });
    expect(state).toEqual({ kind: 'finished', outcome: '2193' });
    expect(copied).toBeGreaterThan(0);
  });

  it('lets a lend within it write in place', async () => {
    expect(await ran({ key: 1n, act: 'write', nested: true })).toEqual({
      state: { kind: 'finished', outcome: '173' },
      copied: 0,
    });
  });

  it.each([
    [
      'a key no element stands at',
      { key: 7n, act: 'write' },
      'Index 7 is out of range for an array of length 3.',
    ],
    [
      'a write past the lent array',
      { key: 1n, act: 'past the end' },
      'Index 5 is out of range for an array of length 1.',
    ],
    [
      'a write to another element of the rows the checker missed',
      { key: 1n, act: 'missed' },
      lentPlaceChanged,
    ],
  ] satisfies [string, Scenario, string][])('panics on %s', async (_, scenario, message) => {
    const { state } = await ran(scenario);
    expect(state).toMatchObject({ kind: 'panicked', message });
  });
});

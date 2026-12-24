/**
 * What the optimizer makes of code written by hand, one transformation's case each, every result
 * verified; and what it does to a compiled program: nothing more on a second run. That the order of
 * entries changes nothing holds by construction (each entry is optimized alone) and over the corpus
 * (test/sweep compile-order, lowering a program's entries in another order).
 */

import { describe, expect, it } from 'vitest';
import { definitionOf } from '../../../test/main-runs.test-kit.ts';
import { codeEntry, programOf } from '../../definition/definition.test-kit.ts';
import type { Instruction } from '../../definition/instructions/instruction.ts';
import type { CodeFunction, RegisterEntry } from '../../definition/tables/functions.ts';
import type { Definition } from '../../definition/tables/index.ts';
import type { TypeReference } from '../../definition/tables/types.ts';
import { validationIssues } from '../../definition/validation/index.ts';
import { optimize } from './index.ts';

const int: RegisterEntry = { type: { kind: 'primitive', name: 'Int' }, borrowed: false };
const pair: TypeReference = { kind: 'tuple', elements: [] };
const counted: RegisterEntry = { type: pair, borrowed: false };
const nested: RegisterEntry = { type: { kind: 'tuple', elements: [pair] }, borrowed: false };
/** A function value whose type says it may reach a disposable: when it lets go shows (§16). */
const disposing: RegisterEntry = {
  type: { kind: 'function', reachesDisposable: true, parameters: [], result: pair },
  borrowed: false,
};

/** `program`, throwing what the verifier finds in it. */
function verified(program: Definition): Definition {
  const issues = validationIssues(program);
  if (issues.length > 0) {
    throw new Error(`The verifier refuses it: ${issues.join('; ')}`);
  }
  return program;
}

/** `entry` optimized, the verifier finding nothing in what it gives. */
function optimized(entry: CodeFunction): CodeFunction {
  return verified(optimize(programOf([entry]))).functions[0] as CodeFunction;
}

/**
 * A simple entry of `registers` running `instructions`, its first registers its `parameters`, the
 * verifier finding nothing in it.
 */
function written(
  registers: readonly RegisterEntry[],
  instructions: readonly Instruction[],
  parameters: CodeFunction['parameters'] = [],
): CodeFunction {
  const entry = { ...codeEntry(registers, instructions), parameters: [...parameters] };
  verified(programOf([entry]));
  return entry;
}

describe('the optimizer, on code written by hand', () => {
  it('merges a register moved into another it never holds a value apart from', () => {
    const { instructions, registers } = optimized(
      written(
        [int, int],
        [
          { kind: 'constant', dst: 0, constant: 0 },
          { kind: 'move', dst: 1, src: 0 },
          { kind: 'return', value: 1, releasing: [] },
        ],
      ),
    );
    expect(instructions).toEqual([
      { kind: 'constant', dst: 0, constant: 0 },
      { kind: 'return', value: 0, releasing: [] },
    ]);
    expect(registers).toEqual([int]);
  });

  it('lets go of only what some path leaves owning', () => {
    const { instructions } = optimized(
      written(
        [counted, counted],
        [
          { kind: 'tuple', dst: 0, elements: [] },
          { kind: 'move', dst: 1, src: 0 },
          { kind: 'letGo', registers: [0] },
          { kind: 'return', value: 1, releasing: [0] },
        ],
      ),
    );
    expect(instructions).toEqual([
      { kind: 'tuple', dst: 0, elements: [] },
      { kind: 'return', value: 0, releasing: [] },
    ]);
  });

  it("writes a variable's new value into it, its old one let go of first", () => {
    const { instructions, registers } = optimized(
      written(
        [counted, counted],
        [
          { kind: 'tuple', dst: 0, elements: [] },
          { kind: 'tuple', dst: 1, elements: [] },
          { kind: 'letGo', registers: [0] },
          { kind: 'move', dst: 0, src: 1 },
          { kind: 'return', value: 0, releasing: [] },
        ],
      ),
    );
    expect(instructions).toEqual([
      { kind: 'tuple', dst: 0, elements: [] },
      { kind: 'letGo', registers: [0] },
      { kind: 'tuple', dst: 0, elements: [] },
      { kind: 'return', value: 0, releasing: [] },
    ]);
    expect(registers).toEqual([counted]);
  });

  it('keeps when a value that may reach a disposable lets go', () => {
    const code = written(
      [disposing, disposing],
      [
        { kind: 'closure', dst: 0, instance: { kind: 'entry', function: 0 }, captures: [] },
        { kind: 'closure', dst: 1, instance: { kind: 'entry', function: 0 }, captures: [] },
        { kind: 'letGo', registers: [0] },
        { kind: 'return', value: 1, releasing: [] },
      ],
    );
    expect(optimized(code).instructions).toEqual(code.instructions);
  });

  it('deletes what makes a value nothing uses, letting go of what it took', () => {
    const { instructions } = optimized(
      written(
        [counted, nested, int],
        [
          { kind: 'tuple', dst: 0, elements: [] },
          { kind: 'tuple', dst: 1, elements: [0] },
          { kind: 'constant', dst: 2, constant: 0 },
          { kind: 'return', value: 2, releasing: [1] },
        ],
      ),
    );
    expect(instructions).toEqual([
      { kind: 'constant', dst: 0, constant: 0 },
      { kind: 'return', value: 0, releasing: [] },
    ]);
  });

  it("keeps a pass counter a slot read alone reads, as the read's counter", () => {
    // Unverified: a slot read needs the dictionaries of a shared entry, which the optimizer never
    // reads; what it reads is that the slot read reads its counter (operandsOf).
    const entry = codeEntry(
      [int, int],
      [
        { kind: 'constant', dst: 0, constant: 0 },
        { kind: 'constant', dst: 1, constant: { kind: 'slot', slot: 0, pass: 0 } },
        { kind: 'return', value: 1, releasing: [] },
      ],
    );
    const { instructions } = optimize(programOf([entry])).functions[0] as CodeFunction;
    expect(instructions).toEqual(entry.instructions);
  });

  it('threads jumps, deletes those to the next instruction and what no path reaches', () => {
    const { instructions } = optimized(
      written(
        [int],
        [
          { kind: 'constant', dst: 0, constant: 0 },
          { kind: 'jump', target: 3 },
          { kind: 'jump', target: 0 },
          { kind: 'jump', target: 4 },
          { kind: 'return', value: 0, releasing: [] },
        ],
      ),
    );
    expect(instructions).toEqual([
      { kind: 'constant', dst: 0, constant: 0 },
      { kind: 'return', value: 0, releasing: [] },
    ]);
  });

  it('keeps what a `given` skips to, where traces find its body begins', () => {
    const { instructions } = optimized(
      written(
        [int, int],
        [
          { kind: 'given', parameter: 0, target: 3 },
          { kind: 'constant', dst: 1, constant: 0 },
          { kind: 'jump', target: 4 },
          { kind: 'copy', dst: 1, src: 0 },
          { kind: 'return', value: 1, releasing: [] },
        ],
        [{ hasDefault: true }],
      ),
    );
    const [given] = instructions;
    expect(given?.kind === 'given' && instructions[given.target]).toEqual({
      kind: 'copy',
      dst: 1,
      src: 0,
    });
  });
});

describe('the optimizer, on compiled programs', () => {
  const definition = definitionOf(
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
    ].join('\n'),
  );

  it('changes nothing in what it optimized already', () => {
    expect(optimize(definition)).toEqual(definition);
  });
});

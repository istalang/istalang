/**
 * Control and lends as codegen writes them. A `switch`: a variant past its targets goes to
 * `otherwise`, and with no `otherwise`, the targets cover every variant, so one past them breaks an
 * invariant rather than jumping anywhere. A `branch` to the next instruction falls into it, so only
 * where it jumps is a case. A lend steps into an element by its key's register, and an unwinding
 * ends the lends its entry opened.
 */

import { describe, expect, it } from 'vitest';
import { codeEntry } from '../../definition/definition.test-kit.ts';
import type { Instruction } from '../../definition/instructions/instruction.ts';
import type { Place } from '../../definition/instructions/places.ts';
import { unwoundRegisters } from './holders.ts';
import { type EntryScope, emitInstruction } from './index.ts';

const scopeOf = (): EntryScope => ({
  index: 0,
  entry: codeEntry([], []),
  functions: [],
  types: [],
  constants: [],
  dictionaries: [],
  onFrames: false,
  jumps: new Set(),
});

class Unreachable extends Error {}

/**
 * Where `instruction`, the first of its entry, goes with `r0` holding `value`: undefined where it
 * falls into the next one.
 */
function wentTo(instruction: Instruction, value: unknown, scope = scopeOf()): unknown {
  const code = emitInstruction(scope, instruction, 0);
  const run = new Function(
    'r0',
    'unreachableHere',
    `let pc; for (let once = true; once; once = false) { ${code} } return pc;`,
  );
  return run(value, () => new Unreachable());
}

describe('a switch', () => {
  const targets = [3, 5];

  it('goes to the target of its variant', () => {
    expect(wentTo({ kind: 'switch', value: 0, targets }, { variant: 1 })).toBe(5);
  });

  it('goes to `otherwise` past its targets', () => {
    expect(wentTo({ kind: 'switch', value: 0, targets, otherwise: 7 }, { variant: 2 })).toBe(7);
  });

  it('breaks an invariant past its targets with no `otherwise`', () => {
    expect(() => wentTo({ kind: 'switch', value: 0, targets }, { variant: 2 })).toThrow(
      Unreachable,
    );
  });
});

describe('a branch', () => {
  const branch = (whenTrue: number, whenFalse: number): Instruction => ({
    kind: 'branch',
    condition: 0,
    whenTrue,
    whenFalse,
  });

  it('falls into the next instruction where its condition goes there', () => {
    expect(wentTo(branch(1, 5), true)).toBeUndefined();
    expect(wentTo(branch(1, 5), false)).toBe(5);
    expect(wentTo(branch(5, 1), true)).toBe(5);
    expect(wentTo(branch(5, 1), false)).toBeUndefined();
  });

  it('makes a case only of where it jumps', () => {
    const scope = scopeOf();
    wentTo(branch(1, 5), true, scope);
    expect([...scope.jumps]).toEqual([5]);
  });

  it('goes either way through `pc` where neither is next', () => {
    expect(wentTo(branch(3, 5), true)).toBe(3);
    expect(wentTo(branch(3, 5), false)).toBe(5);
  });
});

describe('a lend', () => {
  const place: Place = { root: { kind: 'cell', register: 0 }, path: [{ kind: 'element', key: 1 }] };

  it('refers to its element by the key its register holds', () => {
    expect(emitInstruction(scopeOf(), { kind: 'lend', into: 2, place }, 0)).toBe(
      `r2 = lend("cell", r0, [{ kind: 'element', key: r1 }]);`,
    );
  });

  it('empties its register as it ends, so an unwinding past it ends it once', () => {
    expect(emitInstruction(scopeOf(), { kind: 'endLend', reference: 2 }, 0)).toBe(
      'endLend(r2); r2 = undefined;',
    );
    const unit = { kind: 'primitive', name: 'Unit' } as const;
    const lent = codeEntry(
      [0, 1, 2].map(() => ({ type: { kind: 'reference', to: unit }, borrowed: true }) as const),
      [{ kind: 'lend', into: 2, place }],
    );
    expect(unwoundRegisters({ entry: lent, types: [] })).toEqual(['r2']);
  });
});

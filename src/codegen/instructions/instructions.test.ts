/**
 * Control, lends and let-gos as codegen writes them. A `switch`: a variant past its targets goes to
 * `otherwise`, and with no `otherwise`, the targets cover every variant, so one past them breaks an
 * invariant rather than jumping anywhere. A `branch` to the next instruction falls into it, so only
 * where it jumps is a case. A lend steps into an element by its key's register, and an unwinding
 * ends the lends its entry opened. A let-go passes over the registers every path reaching it
 * emptied.
 */

import { describe, expect, it } from 'vitest';
import { codeEntry } from '../../definition/definition.test-kit.ts';
import type { Instruction } from '../../definition/instructions/instruction.ts';
import type { Place } from '../../definition/instructions/places.ts';
import type { CodeFunction } from '../../definition/tables/functions.ts';
import { unwindingOf } from '../unwinding.ts';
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
  owning: () => true,
  emptyBefore: () => false,
  unwinding: { unwound: [], readAfter: () => true },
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

  it('empties its register as it ends where an unwinding after would end it again', () => {
    expect(emitInstruction(scopeOf(), { kind: 'endLend', reference: 2 }, 0)).toBe(
      'endLend(r2); r2 = undefined;',
    );
    const readNowhere: EntryScope = {
      ...scopeOf(),
      unwinding: { unwound: [], readAfter: () => false },
    };
    expect(emitInstruction(readNowhere, { kind: 'endLend', reference: 2 }, 0)).toBe('endLend(r2);');
    const unit = { kind: 'primitive', name: 'Unit' } as const;
    const lent = codeEntry(
      [0, 1, 2].map(() => ({ type: { kind: 'reference', to: unit }, borrowed: true }) as const),
      [{ kind: 'lend', into: 2, place }],
    );
    expect(unwindingOf(lent, () => false).unwound).toEqual([2]);
  });
});

describe('a let-go', () => {
  const tuple: CodeFunction['registers'][number] = {
    type: { kind: 'tuple', elements: [{ kind: 'primitive', name: 'String' }] },
    borrowed: false,
  };
  const emptying = (empty: readonly number[]): EntryScope => ({
    ...scopeOf(),
    entry: codeEntry([tuple, tuple], []),
    emptyBefore: (_, register) => empty.includes(register),
  });
  const letGo: Instruction = { kind: 'letGo', registers: [0, 1] };

  it('lets go of only the registers some path reaching it leaves holding a value', () => {
    expect(emitInstruction(emptying([1]), letGo, 0)).toBe('r0 = letGo(r0);');
    expect(emitInstruction(emptying([0, 1]), letGo, 0)).toBe('');
  });

  it('empties only the registers a path after reads', () => {
    const readingFirst: EntryScope = {
      ...emptying([]),
      unwinding: { unwound: [], readAfter: (_, register) => register === 0 },
    };
    expect(emitInstruction(readingFirst, letGo, 0)).toBe('r0 = letGo(r0, r1);');
  });
});

describe('a construction', () => {
  const counted: CodeFunction['registers'][number] = {
    type: { kind: 'tuple', elements: [{ kind: 'primitive', name: 'String' }] },
    borrowed: false,
  };
  const borrowed = { ...counted, borrowed: true };
  const built = (dst: CodeFunction['registers'][number]) =>
    emitInstruction(
      { ...scopeOf(), entry: codeEntry([dst], []) },
      { kind: 'tuple', dst: 0, elements: [] },
      0,
    );

  it('builds a counted register its value already held, so no hold follows it', () => {
    expect(built(counted)).toBe('r0 = tuple([]);');
  });

  it('builds a plain register its value held by none', () => {
    expect(built(borrowed)).toBe('r0 = tuple([], false);');
  });
});

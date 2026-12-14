/**
 * Lends, let-gos and constructions as codegen writes them (control's own: ../control/). A lend steps
 * into an element by its key's register, and an unwinding ends the lends its entry opened. A let-go
 * passes over the registers every path reaching it emptied.
 */

import { describe, expect, it } from 'vitest';
import { codeEntry } from '../../definition/definition.test-kit.ts';
import type { Instruction } from '../../definition/instructions/instruction.ts';
import type { Place } from '../../definition/instructions/places.ts';
import type { CodeFunction } from '../../definition/tables/functions.ts';
import type { Edges } from '../control/edges.ts';
import { unwindingOf } from '../unwinding.ts';
import { type EntryScope, emitInstruction as emitWithEdges } from './index.ts';

const scopeOf = (): EntryScope => ({
  index: 0,
  entry: codeEntry([], []),
  functions: [],
  types: [],
  constants: [],
  dictionaries: [],
  onFrames: false,
  emptyBefore: () => false,
  unwinding: { unwound: [], readAfter: () => true },
});

/** No line here goes anywhere but on. */
const noEdges: Edges = {
  to: () => '',
  away: () => '',
  branch: () => '',
  dispatch: () => '',
};

const emitInstruction = (scope: EntryScope, instruction: Instruction, at: number) =>
  emitWithEdges(scope, instruction, at, noEdges);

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

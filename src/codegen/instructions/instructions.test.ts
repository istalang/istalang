/**
 * Lends, let-gos and constructions as codegen writes them (control's own: ../control/). A lend steps
 * into an element by its key's register, and an unwinding ends the lends its entry opened. A let-go
 * passes over the registers every path reaching it emptied.
 */

import { describe, expect, it } from 'vitest';
import { registerClassesIn } from '../../definition/analysis/forward.ts';
import { codeEntry } from '../../definition/definition.test-kit.ts';
import type { Instruction } from '../../definition/instructions/instruction.ts';
import type { Place } from '../../definition/instructions/places.ts';
import type { CodeFunction } from '../../definition/tables/functions.ts';
import type { Edges } from '../control/edges.ts';
import { register } from '../registers/names.ts';
import { unwindingOf } from '../registers/unwinding.ts';
import type { EntryScope } from './entry-scope.ts';
import { emitInstruction } from './index.ts';

/** A scope over `entry`, each register's class as its declaration says. */
const scopeOf = (entry: CodeFunction = codeEntry([], [])): EntryScope => ({
  index: 0,
  entry,
  functions: [],
  types: [],
  constants: [],
  dictionaries: [],
  onFrames: false,
  typesCells: false,
  nameOf: register,
  classOf: registerClassesIn(entry, []),
  unwinding: { unwound: [], readAfter: () => true },
});

/** No line here goes anywhere but on. */
const noEdges: Edges = {
  to: () => '',
  away: () => '',
  parked: () => '',
  branch: () => '',
  dispatch: () => '',
};

/** The line of `instruction`, at `at`, going on nowhere but on. */
const emitted = (scope: EntryScope, instruction: Instruction, at: number) =>
  emitInstruction(scope, instruction, at, noEdges);

describe('a lend', () => {
  const place: Place = { root: { kind: 'cell', register: 0 }, path: [{ kind: 'element', key: 1 }] };

  it('refers to its element by the key its register holds', () => {
    expect(emitted(scopeOf(), { kind: 'lend', into: 2, place }, 0)).toBe(
      `r2 = lend("cell", r0, [{ kind: 'element', key: r1 }]);`,
    );
  });

  it('empties its register as it ends where an unwinding after would end it again', () => {
    expect(emitted(scopeOf(), { kind: 'endLend', reference: 2 }, 0)).toBe(
      'endLend(r2); r2 = undefined;',
    );
    const readNowhere: EntryScope = {
      ...scopeOf(),
      unwinding: { unwound: [], readAfter: () => false },
    };
    expect(emitted(readNowhere, { kind: 'endLend', reference: 2 }, 0)).toBe('endLend(r2);');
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
  const scope = scopeOf(codeEntry([tuple, tuple], []));
  const letGo: Instruction = { kind: 'letGo', registers: [0, 1] };

  it('lets go of every register it names, as the optimizer left it exact', () => {
    expect(emitted(scope, letGo, 0)).toBe('r0 = r1 = letGo(r0, r1);');
  });

  it('empties only the registers a path after reads', () => {
    const readingFirst: EntryScope = {
      ...scope,
      unwinding: { unwound: [], readAfter: (_, read) => read === 0 },
    };
    expect(emitted(readingFirst, letGo, 0)).toBe('r0 = letGo(r0, r1);');
  });
});

describe('a construction', () => {
  const counted: CodeFunction['registers'][number] = {
    type: { kind: 'tuple', elements: [{ kind: 'primitive', name: 'String' }] },
    borrowed: false,
  };
  const borrowed = { ...counted, borrowed: true };
  const built = (dst: CodeFunction['registers'][number]) =>
    emitted(scopeOf(codeEntry([dst], [])), { kind: 'tuple', dst: 0, elements: [] }, 0);

  it('builds a counted register its value already held, so no hold follows it', () => {
    expect(built(counted)).toBe('r0 = tuple([]);');
  });

  it('builds a plain register its value held by none', () => {
    expect(built(borrowed)).toBe('r0 = tuple([], false);');
  });
});

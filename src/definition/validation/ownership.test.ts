/**
 * The ownership verifier (ownership.ts) over code written by hand, for the rules no mutant of
 * lowered code reaches (the corpus sweep's ownership check holds it to the rest).
 */

import { describe, expect, it } from 'vitest';
import { codeEntry } from '../definition.test-kit.ts';
import type { Instruction } from '../instructions/instruction.ts';
import type { CodeFunction } from '../tables/functions.ts';
import type { TypeReference } from '../tables/types.ts';
import { emptyBefore, ownershipIssues } from './ownership.ts';

const unit: TypeReference = { kind: 'primitive', name: 'Unit' };

/** An entry of a borrowed `Bool` parameter, a value and a tuple of it, running `instructions`. */
function entryRunning(instructions: readonly Instruction[]): CodeFunction {
  const value = { kind: 'primitive', name: 'String' } as const;
  const registers: CodeFunction['registers'] = [
    { type: { kind: 'primitive', name: 'Bool' }, borrowed: true },
    { type: value, borrowed: false },
    { type: { kind: 'tuple', elements: [value] }, borrowed: false },
    { type: { kind: 'primitive', name: 'Unit' }, borrowed: false },
  ];
  return { ...codeEntry(registers, instructions), parameters: [{ hasDefault: false }] };
}

describe('the ownership verifier', () => {
  it('refuses a read of a register one path moved out of, a hold dropped there', () => {
    const code = entryRunning([
      { kind: 'constant', dst: 1, constant: 0 },
      { kind: 'branch', condition: 0, whenTrue: 2, whenFalse: 4 },
      { kind: 'tuple', dst: 2, elements: [1] },
      { kind: 'jump', target: 6 },
      { kind: 'constant', dst: 2, constant: 1 },
      { kind: 'jump', target: 6 },
      {
        kind: 'call',
        dst: 3,
        callee: { kind: 'entry', function: 0 },
        arguments: [{ kind: 'value', register: 1 }],
      },
      { kind: 'return', value: 2, releasing: [1, 3] },
    ]);
    expect(ownershipIssues(code, [])).toEqual([
      'at 6 (call): reads register 1, moved out of on some path.',
    ]);
  });

  it('passes a read of a register one path never wrote, where a test tells the paths apart', () => {
    const code = entryRunning([
      { kind: 'branch', condition: 0, whenTrue: 1, whenFalse: 2 },
      { kind: 'constant', dst: 1, constant: 0 },
      { kind: 'branch', condition: 0, whenTrue: 3, whenFalse: 4 },
      {
        kind: 'call',
        dst: 3,
        callee: { kind: 'entry', function: 0 },
        arguments: [{ kind: 'value', register: 1 }],
      },
      { kind: 'constant', dst: 2, constant: 1 },
      { kind: 'return', value: 2, releasing: [1, 3] },
    ]);
    expect(ownershipIssues(code, [])).toEqual([]);
  });

  it('refuses a return letting go of the value it returns', () => {
    const code = entryRunning([
      { kind: 'constant', dst: 2, constant: 1 },
      { kind: 'return', value: 2, releasing: [2] },
    ]);
    expect(ownershipIssues(code, [])).toEqual([
      'at 1 (return): moves out of register 2 and lets go of it.',
    ]);
  });

  it('refuses a read past a last use on one path, where a test tells no paths apart', () => {
    const code = entryRunning([
      { kind: 'constant', dst: 1, constant: 0 },
      { kind: 'branch', condition: 0, whenTrue: 2, whenFalse: 3 },
      { kind: 'letGo', registers: [1], lastUse: true },
      { kind: 'copy', dst: 2, src: 1 },
      { kind: 'return', value: 2, releasing: [1] },
    ]);
    expect(ownershipIssues(code, [])).toEqual([
      'at 3 (copy): reads register 1 past its last use on some path.',
    ]);
  });

  it('refuses a read of a borrow whose source let go at its last use', () => {
    const value = { kind: 'primitive', name: 'String' } as const;
    const code = {
      ...codeEntry(
        [
          { type: value, borrowed: false },
          { type: { kind: 'tuple', elements: [value] }, borrowed: false },
          { type: value, borrowed: true },
        ],
        [
          { kind: 'constant', dst: 0, constant: 0 },
          { kind: 'tuple', dst: 1, elements: [0] },
          { kind: 'tupleItem', dst: 2, src: 1, index: 0 },
          { kind: 'letGo', registers: [1], lastUse: true },
          { kind: 'copy', dst: 0, src: 2 },
          { kind: 'return', value: 0, releasing: [1] },
        ],
      ),
      parameters: [],
    };
    expect(ownershipIssues(code, [])).toEqual([
      'at 4 (copy): reads register 2, borrowed from register 1, which no longer holds it on some path.',
    ]);
  });

  it('refuses a last use letting go of what may reach a disposable', () => {
    const disposable: TypeReference = {
      kind: 'function',
      reachesDisposable: true,
      parameters: [],
      result: unit,
    };
    const code = {
      ...codeEntry(
        [
          { type: disposable, borrowed: false },
          { type: unit, borrowed: false },
        ],
        [
          { kind: 'closure', dst: 0, instance: { kind: 'entry', function: 0 }, captures: [] },
          { kind: 'letGo', registers: [0], lastUse: true },
          { kind: 'constant', dst: 1, constant: 0 },
          { kind: 'return', value: 1, releasing: [0] },
        ],
      ),
      parameters: [],
    };
    expect(ownershipIssues(code, [])).toEqual([
      'at 1 (letGo): lets go of register 0 at its last use, though its value may reach a disposable.',
    ]);
  });

  it('holds an owned parameter from the start, and a handed argument moved into its call', () => {
    const array: TypeReference = { kind: 'tuple', elements: [unit] };
    const code = {
      ...codeEntry(
        [
          { type: array, borrowed: false },
          { type: unit, borrowed: false },
        ],
        [
          {
            kind: 'call',
            dst: 1,
            callee: { kind: 'entry', function: 0 },
            arguments: [{ kind: 'handed', register: 0 }],
          },
          { kind: 'tuple', dst: 0, elements: [1] },
          { kind: 'return', value: 0, releasing: [] },
        ],
      ),
      parameters: [{ hasDefault: false }],
    };
    expect(ownershipIssues(code, [])).toEqual([]);
  });
});

describe('what a register holds where a let-go finds it (`emptyBefore`)', () => {
  it('is empty after a move out of it or a let-go of it, and not where one path still owns it', () => {
    const code = entryRunning([
      { kind: 'constant', dst: 1, constant: 0 },
      { kind: 'tuple', dst: 2, elements: [1] },
      { kind: 'branch', condition: 0, whenTrue: 3, whenFalse: 5 },
      { kind: 'letGo', registers: [2] },
      { kind: 'jump', target: 5 },
      { kind: 'letGo', registers: [1, 2] },
      { kind: 'return', value: 3, releasing: [1, 2] },
    ]);
    const empty = emptyBefore(code);
    expect([empty(1, 1), empty(2, 2), empty(4, 2), empty(5, 2), empty(6, 1), empty(6, 2)]).toEqual([
      false,
      false,
      true,
      false,
      true,
      true,
    ]);
  });

  it('owns what a conditional write found only where it jumps, and never calls a borrowed one empty', () => {
    const code = entryRunning([
      { kind: 'contextConstant', dst: 1, name: 'seen', target: 2 },
      { kind: 'return', value: 3, releasing: [1] },
      { kind: 'letGo', registers: [1] },
      { kind: 'return', value: 3, releasing: [] },
    ]);
    const empty = emptyBefore(code);
    expect([empty(1, 1), empty(2, 1), empty(3, 1), empty(0, 0)]).toEqual([
      true,
      false,
      true,
      false,
    ]);
  });

  it('calls nothing empty where no path reaches', () => {
    const code = entryRunning([
      { kind: 'return', value: 3, releasing: [] },
      { kind: 'letGo', registers: [1] },
    ]);
    expect(emptyBefore(code)(1, 1)).toBe(false);
  });
});

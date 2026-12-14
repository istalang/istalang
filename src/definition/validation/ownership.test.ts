/**
 * The ownership verifier (ownership.ts) over code written by hand, for the rules no mutant of
 * lowered code reaches (the corpus sweep's ownership check holds it to the rest).
 */

import { describe, expect, it } from 'vitest';
import { codeEntry } from '../definition.test-kit.ts';
import type { TypeReference } from '../tables/types.ts';
import { handWrittenEntry } from './ownership.test-kit.ts';
import { ownershipIssues } from './ownership.ts';

const unit: TypeReference = { kind: 'primitive', name: 'Unit' };

describe('the ownership verifier', () => {
  it('refuses a read of a register one path moved out of, a hold dropped there', () => {
    const code = handWrittenEntry([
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
      { kind: 'return', value: 2, releasing: [1] },
    ]);
    expect(ownershipIssues(code, [])).toEqual([
      'at 6 (call): reads register 1, moved out of on some path.',
    ]);
  });

  it('passes a read of a register one path never wrote, where a test tells the paths apart', () => {
    const code = handWrittenEntry([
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
      { kind: 'return', value: 2, releasing: [1] },
    ]);
    expect(ownershipIssues(code, [])).toEqual([]);
  });

  it('refuses a return letting go of the value it returns', () => {
    const code = handWrittenEntry([
      { kind: 'constant', dst: 2, constant: 1 },
      { kind: 'return', value: 2, releasing: [2] },
    ]);
    expect(ownershipIssues(code, [])).toEqual([
      'at 1 (return): moves out of register 2 and lets go of it.',
    ]);
  });

  it('refuses a read past a last use on one path, where a test tells no paths apart', () => {
    const code = handWrittenEntry([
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

  it('passes a plain register read after a move out of it, and refuses a let-go of one', () => {
    const moved = handWrittenEntry([
      { kind: 'constant', dst: 3, constant: 0 },
      { kind: 'move', dst: 3, src: 3 },
      { kind: 'tuple', dst: 2, elements: [3] },
      { kind: 'copy', dst: 3, src: 3 },
      { kind: 'return', value: 2, releasing: [] },
    ]);
    expect(ownershipIssues(moved, [])).toEqual([]);
    const released = handWrittenEntry([
      { kind: 'constant', dst: 3, constant: 0 },
      { kind: 'constant', dst: 2, constant: 1 },
      { kind: 'letGo', registers: [3] },
      { kind: 'return', value: 2, releasing: [3] },
    ]);
    expect(ownershipIssues(released, [])).toEqual([
      'at 2 (letGo): lets go of register 3, which owns nothing.',
      'at 3 (return): lets go of register 3, which owns nothing.',
    ]);
  });

  it('refuses a counted register read after a move out of it', () => {
    const code = handWrittenEntry([
      { kind: 'constant', dst: 1, constant: 0 },
      { kind: 'move', dst: 2, src: 1 },
      { kind: 'copy', dst: 1, src: 1 },
      { kind: 'return', value: 2, releasing: [1] },
    ]);
    expect(ownershipIssues(code, [])).toEqual([
      'at 2 (copy): reads register 1, moved out of on some path.',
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

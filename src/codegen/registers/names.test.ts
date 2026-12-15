/**
 * How a release build names an entry's registers (registers/names.ts), over code written by hand;
 * the corpus sweep holds every program to running alike with the names shared
 * (test/sweep/checks/shared-names.ts).
 */

import { describe, expect, it } from 'vitest';
import { codeEntry } from '../../definition/definition.test-kit.ts';
import type { Instruction } from '../../definition/instructions/instruction.ts';
import type { CodeFunction } from '../../definition/tables/functions.ts';
import { type RegisterSpelling, registerNamesOf } from './names.ts';

const bool = { type: { kind: 'primitive', name: 'Bool' }, borrowed: false } as const;

/** An entry of `count` Bool registers running `instructions`. */
const entryOf = (count: number, instructions: readonly Instruction[]): CodeFunction =>
  codeEntry(
    Array.from({ length: count }, () => bool),
    instructions,
  );

/** Each register's value passed on to the next, each dead once the next is written. */
const chain = entryOf(4, [
  { kind: 'constant', dst: 0, constant: 0 },
  { kind: 'not', dst: 1, src: 0 },
  { kind: 'not', dst: 2, src: 1 },
  { kind: 'not', dst: 3, src: 2 },
  { kind: 'return', value: 3, releasing: [] },
]);

/** The name of each of `code`'s registers, by index, as a release build spells them. */
const shared = (code: CodeFunction, unwound: readonly number[] = []) => {
  const { nameOf } = registerNamesOf(code, 'shared', { onFrames: false, unwound });
  return code.registers.map((_, each) => nameOf(each));
};

describe('the names a release build gives registers', () => {
  it('shares a name between registers never holding values at once', () => {
    const names = shared(chain);
    expect(names[0]).toBe(names[2]);
    expect(names[1]).toBe(names[3]);
    expect(new Set(names).size).toBe(2);
  });

  it("gives an instruction's source and destination names of their own", () => {
    const names = shared(chain);
    expect(names[0]).not.toBe(names[1]);
    expect(names[2]).not.toBe(names[3]);
  });

  it('gives registers live at once names of their own', () => {
    const names = shared(
      entryOf(3, [
        { kind: 'constant', dst: 0, constant: 0 },
        { kind: 'constant', dst: 1, constant: 0 },
        { kind: 'equal', dst: 2, left: 0, right: 1 },
        { kind: 'return', value: 2, releasing: [] },
      ]),
    );
    expect(names[0]).not.toBe(names[1]);
  });

  it("gives a slot read's pass counter a name of its own while the slot reads it", () => {
    const names = shared(
      entryOf(3, [
        { kind: 'constant', dst: 0, constant: 0 },
        { kind: 'constant', dst: 1, constant: 0 },
        { kind: 'blankStruct', dst: 2, type: { kind: 'slot', slot: 0, pass: 0 } },
        { kind: 'return', value: 1, releasing: [] },
      ]),
    );
    expect(names[0]).not.toBe(names[1]);
  });

  it("shares a catch's registers' names only among them", () => {
    const names = shared(chain, [1, 3]);
    expect(names[1]).toBe(names[3]);
    expect([names[0], names[2]]).not.toContain(names[1]);
  });

  it('keeps a register live across a loop apart from every one the loop writes', () => {
    const names = shared(
      entryOf(3, [
        { kind: 'constant', dst: 0, constant: 0 },
        { kind: 'constant', dst: 1, constant: 0 },
        { kind: 'branch', condition: 1, whenTrue: 3, whenFalse: 5 },
        { kind: 'not', dst: 2, src: 1 },
        { kind: 'jump', target: 1 },
        { kind: 'return', value: 0, releasing: [] },
      ]),
    );
    expect(names[0]).not.toBe(names[1]);
    expect(names[0]).not.toBe(names[2]);
  });

  it('names each register by its index in a debug build, and on a frame record', () => {
    const namesOf = ({ nameOf }: RegisterSpelling) => [0, 1, 2, 3].map(nameOf);
    const indexed = ['r0', 'r1', 'r2', 'r3'];
    expect(namesOf(registerNamesOf(chain, 'indexed', { onFrames: false, unwound: [] }))).toEqual(
      indexed,
    );
    expect(namesOf(registerNamesOf(chain, 'shared', { onFrames: true, unwound: [] }))).toEqual(
      indexed,
    );
  });
});

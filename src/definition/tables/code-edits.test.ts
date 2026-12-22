/**
 * Editing a code entry keeps every reference into it in step (code-edits.ts): over generated
 * entries and edits, each instruction kept, a `park` among them, stands where its position maps to,
 * each label lands on the instruction it named, or on the next one kept where that one went, and
 * each span stays beside its instruction; renaming registers renames them everywhere. A frame's
 * `parkedAt` is runtime state, never in a Definition: the optimizer runs before any frame exists.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { codeEntry } from '../definition.test-kit.ts';
import { type Instruction, operandsOf } from '../instructions/instruction.ts';
import { editedCode, withRegisters } from './code-edits.ts';

const register = { type: { kind: 'primitive', name: 'Bool' }, borrowed: false } as const;

/** An instruction of an entry of `length` instructions, naming labels and register 0 or 1. */
const instructionIn = (length: number): fc.Arbitrary<Instruction> => {
  const label = fc.nat({ max: length - 1 });
  return fc.oneof(
    label.map((target): Instruction => ({ kind: 'jump', target })),
    fc.tuple(label, label).map(
      ([whenTrue, whenFalse]): Instruction => ({
        kind: 'branch',
        condition: 1,
        whenTrue,
        whenFalse,
      }),
    ),
    label.map((stop): Instruction => ({ kind: 'park', dst: 0, stop, site: '', keeps: [] })),
    fc.constant<Instruction>({ kind: 'letGo', registers: [0] }),
    fc.constant<Instruction>({ kind: 'stopped' }),
  );
};

/** An entry, and an edit of each instruction: kept, deleted or doubled. */
const editedEntry = fc.integer({ min: 1, max: 24 }).chain((length) =>
  fc.record({
    instructions: fc.array(instructionIn(length), { minLength: length, maxLength: length }),
    edits: fc.array(fc.constantFrom('keep', 'delete', 'double'), {
      minLength: length,
      maxLength: length,
    }),
  }),
);

describe('editing a code entry', () => {
  it('lands each label on its instruction, or on the next kept, spans and parks beside', () => {
    fc.assert(
      fc.property(editedEntry, ({ instructions, edits }) => {
        const code = {
          ...codeEntry([register, register], instructions),
          spans: instructions.map((_, at) => ({ start: at, end: at })),
        };
        const edited = editedCode(code, (subject, at) => {
          switch (edits[at]) {
            case 'delete':
              return [];
            case 'double':
              return [{ kind: 'letGo', registers: [1] }, subject];
            default:
              return [subject];
          }
        });
        // Where each original position starts in the edited code, the code's end past the last.
        const widths = edits.map((edit) => ({ keep: 1, delete: 0, double: 2 })[edit]);
        const starts = widths.map((_, at) => widths.slice(0, at).reduce((sum, w) => sum + w, 0));
        const placed = widths.reduce((sum, width) => sum + width, 0);
        const landing = (label: number) => starts[label] ?? placed;
        const kept = instructions.flatMap((subject, at) =>
          edits[at] === 'delete'
            ? []
            : [{ subject, at, position: (starts[at] ?? 0) + (edits[at] === 'double' ? 1 : 0) }],
        );
        for (const { subject, at, position } of kept) {
          const now = edited.instructions[position] ?? { kind: 'unreachable' };
          expect(now.kind).toBe(subject.kind);
          expect(operandsOf(now).labels).toEqual(operandsOf(subject).labels.map(landing));
          expect(edited.spans[position]).toEqual({ start: at, end: at });
        }
        expect(edited.spans).toHaveLength(edited.instructions.length);
      }),
    );
  });

  it('gives the entry itself back where no edit changes it', () => {
    const code = codeEntry([register], [{ kind: 'letGo', registers: [0] }, { kind: 'stopped' }]);
    expect(editedCode(code, (subject) => [subject])).toBe(code);
  });

  it('renames every register an instruction names, the table given anew', () => {
    const code = codeEntry(
      [register, register, register],
      [{ kind: 'move', dst: 2, src: 0 }, { kind: 'letGo', registers: [2, 1] }, { kind: 'stopped' }],
    );
    const renamed = withRegisters(code, (each) => (each === 2 ? 0 : each), [register, register]);
    expect(renamed.instructions).toEqual([
      { kind: 'move', dst: 0, src: 0 },
      { kind: 'letGo', registers: [0, 1] },
      { kind: 'stopped' },
    ]);
    expect(renamed.registers).toHaveLength(2);
  });
});

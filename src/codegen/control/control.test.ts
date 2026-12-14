/**
 * The two ways an entry's body goes from line to line agree: over random code entries whose
 * control flow is reducible, the body jumping through `pc` and the structured one visit the same
 * instructions in the same order for every sequence of branch decisions, and end alike (a return,
 * an unreachable place, or still going). Each line is a probe recording its visit and taking its
 * decision through the edges it is handed, as every control printer does.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { controlFlowOf } from '../../definition/analysis/cfg.ts';
import { codeEntry } from '../../definition/definition.test-kit.ts';
import type { Instruction } from '../../definition/instructions/instruction.ts';
import type { CodeFunction } from '../../definition/tables/functions.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { type BodyLine, type Edges, type LinePrinter, when } from './edges.ts';
import { jumpingBody } from './jumping.ts';
import { structuredBody } from './structured/index.ts';

/** A decision between `count` ways at the instruction at `at`. */
const decision = (at: number, count: number) => `decide(${at}, ${count})`;

/** Whether the decision between two ways at `at` takes the first, a primary expression as a register is. */
const taken = (at: number) => `(${decision(at, 2)} === 1)`;

/** Each line: its visit, then its control through `edges`. */
const probe: LinePrinter = {
  line: (instruction, at, edges) => `visit(${at}); ${controlOf(instruction, at, edges)}`,
  resumed: () => unreachable('No probe parks.'),
};

function controlOf(instruction: Instruction, at: number, edges: Edges): string {
  switch (instruction.kind) {
    case 'jump':
      return edges.to(instruction.target);
    case 'branch':
      return edges.branch(taken(at), instruction.whenTrue, instruction.whenFalse);
    case 'switch':
      // One position past the targets: `otherwise`, or nowhere without it.
      return edges.dispatch(
        decision(at, instruction.targets.length + 1),
        instruction.targets,
        instruction.otherwise,
      );
    case 'given':
      return when(taken(at), edges.to(instruction.target));
    case 'return':
      return 'return "returned";';
    default:
      return '';
  }
}

/** How a run ended other than by returning: still going past its visits, or somewhere unreachable. */
class Ended extends Error {}

/** The instructions `body` visits taking `decisions` in turn, and how it ends. */
function run(body: readonly BodyLine[], decisions: readonly number[]) {
  const visits: number[] = [];
  const visit = (at: number) => {
    visits.push(at);
    if (visits.length > 200) {
      throw new Ended('still going');
    }
  };
  // By the visit it is taken at, as a register's value is, so a decision no line reads changes none after it.
  const decide = (_: number, count: number) =>
    (decisions[visits.length % decisions.length] ?? 0) % count;
  const text = body.map(({ text: line }) => line).join('\n');
  try {
    const ended = new Function('visit', 'decide', 'unreachableHere', text)(
      visit,
      decide,
      () => new Ended('unreachable'),
    );
    return { visits, ended };
  } catch (error) {
    if (error instanceof Ended) {
      return { visits, ended: error.message };
    }
    throw error;
  }
}

/** A random entry of `length` instructions, ending in a `return`, each label inside it. */
const entries = fc.integer({ min: 2, max: 10 }).chain((length) => {
  const label = fc.nat(length - 1);
  const instruction: fc.Arbitrary<Instruction> = fc.oneof(
    label.map((target): Instruction => ({ kind: 'jump', target })),
    fc.tuple(label, label).map(
      ([whenTrue, whenFalse]): Instruction => ({
        kind: 'branch',
        condition: 0,
        whenTrue,
        whenFalse,
      }),
    ),
    fc
      .tuple(fc.array(label, { minLength: 1, maxLength: 3 }), fc.option(label, { nil: undefined }))
      .map(
        ([targets, otherwise]): Instruction =>
          otherwise === undefined
            ? { kind: 'switch', value: 0, targets }
            : { kind: 'switch', value: 0, targets, otherwise },
      ),
    label.map((target): Instruction => ({ kind: 'given', parameter: 0, target })),
    fc.constant<Instruction>({ kind: 'return', value: 0, releasing: [] }),
    fc.constant<Instruction>({ kind: 'letGo', registers: [] }),
  );
  return fc
    .array(instruction, { minLength: length - 1, maxLength: length - 1 })
    .map(
      (instructions): CodeFunction =>
        codeEntry([], [...instructions, { kind: 'return', value: 0, releasing: [] }]),
    );
});

/** `entry`'s structured body, which nests shallowly enough to have one. */
function structuredOf(entry: CodeFunction): readonly BodyLine[] {
  return (
    structuredBody(entry, controlFlowOf(entry), probe) ??
    unreachable('A small entry nests past the bound.')
  );
}

/** A labeled block's or loop's opening. */
const labeled = /^[bl]\d+:/u;

const returning: Instruction = { kind: 'return', value: 0, releasing: [] };

/** An entry switching over `targets`, each a block of one `return` after the switch, by number. */
function switchingTo(targets: readonly number[]): CodeFunction {
  const blocks = Math.max(...targets);
  return codeEntry(
    [],
    [
      { kind: 'switch', value: 0, targets: targets.map((target) => target) },
      ...Array.from({ length: blocks }, () => returning),
    ],
  );
}

describe('an entry’s body', () => {
  it('visits the same instructions structured as jumping, for every sequence of decisions', () => {
    fc.assert(
      fc.property(
        entries,
        fc.array(fc.nat(), { minLength: 1, maxLength: 32 }),
        (entry, decisions) => {
          const flow = controlFlowOf(entry);
          fc.pre(flow.loops.reducible);
          const structured = structuredOf(entry);
          expect(structured.some(({ text }) => text.includes('pc'))).toBe(false);
          expect(run(structured, decisions)).toEqual(
            run(jumpingBody(entry, probe, false), decisions),
          );
        },
      ),
      { numRuns: 500 },
    );
  });

  it('keeps one line per instruction it reaches, and none for one no path reaches', () => {
    const entry = codeEntry(
      [],
      [
        { kind: 'branch', condition: 0, whenTrue: 2, whenFalse: 3 },
        returning,
        { kind: 'jump', target: 0 },
        returning,
      ],
    );
    const lines = structuredOf(entry)
      .map(({ at }) => at)
      .filter((at) => at >= 0);
    expect(lines.toSorted((first, second) => first - second)).toEqual([0, 2, 3]);
  });

  it('holds a branch’s arms each entered once under its `if` and `else`, with no labeled block', () => {
    const entry = codeEntry(
      [],
      [{ kind: 'branch', condition: 0, whenTrue: 1, whenFalse: 2 }, returning, returning],
    );
    const text = structuredOf(entry).map((line) => line.text.trim());
    expect(text).toEqual([
      'visit(0); if ((decide(0, 2) === 1)) {',
      'visit(1); return "returned";',
      '} else {',
      'visit(2); return "returned";',
      '}',
    ]);
  });

  it('holds a switch’s targets each entered once under its cases, however many', () => {
    const many = Array.from({ length: 3000 }, (_, position) => position + 1);
    const text = structuredOf(switchingTo(many)).map((line) => line.text.trim());
    expect(text.some((line) => labeled.test(line))).toBe(false);
    expect(run(structuredOf(switchingTo(many)), [2999]).visits).toEqual([0, 3000]);
  });

  it('jumps through `pc` instead where blocks would nest past what a parser takes', () => {
    // Each target entered twice, so each is a labeled block of its own around the switch.
    const twice = Array.from({ length: 600 }, (_, position) => Math.floor(position / 2) + 1);
    const entry = switchingTo(twice);
    expect(structuredBody(entry, controlFlowOf(entry), probe)).toBeUndefined();
  });
});

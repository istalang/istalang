/**
 * An entry's body as blocks and loops (docs/arch/codegen.md, "Control"), for an entry whose control
 * flow is reducible and that runs on no frame record: Ramsey's "Beyond Relooper" (2022) over the
 * entry's blocks (definition/analysis/cfg.ts), so control goes by `if`, `switch`, `break` and
 * `continue`, never through `pc`.
 *
 * - **A block's code is placed where its immediate dominator's is**, after or under it, so every
 *   edge into it comes from code before it, which a `break` out of a labeled block reaches.
 * - **A block entered once** from its dominator, by an arm of the dominator's branch or switch,
 *   is placed under that arm, so `if (…) { … } else { … }` and `case …:` hold it; one entered once
 *   by the dominator going on or jumping follows the dominator's last line directly. Every other
 *   block it dominates follows a labeled block of its own wrapped around the dominator's code, the
 *   first in the order innermost (Ramsey's `nodeWithin`).
 * - **A loop's header** opens a `for (;;)` labeled by it: an edge back to it is a `continue`, and
 *   falling off the loop's body goes back to it.
 * - **Finishing a line goes somewhere** (../edges.ts): to the block placed right after it where one
 *   is, else wherever falling off the enclosing code goes; an edge there is nothing. Finishing a
 *   `switch` case falls into the next, so leaving one is a `break`.
 * - A label nothing goes to is left out, and its block's braces with it.
 * - **Nesting is bounded** (`deepest`): past it, the entry jumps through `pc` instead
 *   (../jumping.ts), as V8 refuses to parse code nested a few thousand deep.
 * - The placing runs on a work stack of its own, so a long chain of blocks can't overflow the host's
 *   stack.
 */

import type { ControlFlow } from '../../../definition/analysis/cfg.ts';
import { endsBlock, operandsOf } from '../../../definition/instructions/instruction.ts';
import type { CodeFunction } from '../../../definition/tables/functions.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { type BodyLine, branchOver, type Edges, type LinePrinter } from '../edges.ts';
import { caseLabels, casesOf, type SwitchCase, twoWayOf, twoWayOfSwitch } from './choices.ts';

/** How deep structured code may nest before its entry jumps through `pc` instead (the banner). */
const deepest = 200;

/** A labeled statement enclosing the code being placed: a block, named by the block after it, or a loop, by its header. */
interface Enclosing {
  readonly kind: 'block' | 'loop';
  readonly target: number;
}

/** The label naming `enclosing`, the one spelling every `break`, `continue` and opening use. */
function labelOf({ kind, target }: Enclosing): string {
  return `${kind === 'loop' ? 'l' : 'b'}${target}`;
}

/** Where code is placed: what encloses it, where falling off its end goes, and how deep it nests. */
interface Placing {
  readonly enclosing: readonly Enclosing[];
  readonly fallsTo: number | undefined;
  readonly depth: number;
}

/** A line placed: an instruction's or control's text, or where a labeled statement opens or closes. */
type PlacedLine =
  | { readonly kind: 'text'; readonly text: string; readonly at: number; readonly depth: number }
  | { readonly kind: 'opens' | 'closes'; readonly enclosing: Enclosing; readonly depth: number };

/** One step of placing an entry's code, on the work stack. */
type Step =
  | { readonly kind: 'line'; readonly line: PlacedLine }
  | { readonly kind: 'tree' | 'code'; readonly block: number; readonly placing: Placing }
  | {
      readonly kind: 'nest';
      readonly block: number;
      readonly follows: readonly number[];
      readonly placing: Placing;
    };

/**
 * The blocks a block's last line places under its arms: both of a two-way choice's, under an
 * `if`/`else`, or those of a `switch`'s cases (`under`).
 */
type Arms =
  | { readonly kind: 'if'; readonly whenTrue: number; readonly whenFalse: number }
  | {
      readonly kind: 'switch';
      readonly cases: readonly SwitchCase[];
      readonly otherwise: number | undefined;
      readonly under: ReadonlySet<number>;
    };

/** Where a block's last line puts the blocks it alone enters: under its arms, or right after it. */
interface Shape {
  readonly arms: Arms | undefined;
  readonly following: number | undefined;
}

/**
 * `entry`'s body as blocks and loops, over its control flow `flow` (reducible); undefined where it
 * would nest past `deepest`.
 */
export function structuredBody(
  entry: CodeFunction,
  flow: ControlFlow,
  printer: LinePrinter,
): readonly BodyLine[] | undefined {
  const placer = new Placer(entry, flow, printer);
  const top: Placing = { enclosing: [], fallsTo: undefined, depth: 1 };
  return placer.place({ kind: 'tree', block: 0, placing: top });
}

class Placer {
  readonly #entry: CodeFunction;
  readonly #flow: ControlFlow;
  readonly #printer: LinePrinter;
  /** How many edges enter each block from blocks before it in the order. */
  readonly #entries = new Map<number, number>();
  readonly #used = new Set<string>();

  constructor(entry: CodeFunction, flow: ControlFlow, printer: LinePrinter) {
    this.#entry = entry;
    this.#flow = flow;
    this.#printer = printer;
    const { dominators } = flow;
    dominators.order.forEach((block, at) => {
      for (const successor of flow.successors(block)) {
        if ((dominators.positionOf(successor) ?? 0) > at) {
          this.#entries.set(successor, (this.#entries.get(successor) ?? 0) + 1);
        }
      }
    });
  }

  place(first: Step): readonly BodyLine[] | undefined {
    const placed: PlacedLine[] = [];
    const pending: Step[] = [first];
    for (let step = pending.pop(); step !== undefined; step = pending.pop()) {
      if (step.kind === 'line') {
        placed.push(step.line);
      } else if (step.placing.depth > deepest) {
        return undefined;
      } else {
        // Pushed last first, so they run in their order.
        pending.push(...this.#expand(step).toReversed());
      }
    }
    return this.#rendered(placed);
  }

  #expand(step: Exclude<Step, { kind: 'line' }>): readonly Step[] {
    const { block, placing } = step;
    switch (step.kind) {
      case 'tree':
        return this.#flow.loops.headers.has(block)
          ? this.#loop(block, placing)
          : [this.#nest(block, placing)];
      case 'nest':
        return nested(block, step.follows, placing);
      default:
        return this.#code(block, placing);
    }
  }

  /** The loop headed by `block`: its code inside a `for (;;)` falling back to it. */
  #loop(block: number, placing: Placing): readonly Step[] {
    const enclosing: Enclosing = { kind: 'loop', target: block };
    const inner: Placing = {
      enclosing: [...placing.enclosing, enclosing],
      fallsTo: block,
      depth: placing.depth + 1,
    };
    return [
      { kind: 'line', line: { kind: 'opens', enclosing, depth: placing.depth } },
      this.#nest(block, inner),
      { kind: 'line', line: { kind: 'closes', enclosing, depth: placing.depth } },
    ];
  }

  /**
   * `block`'s code within the labeled blocks of every block it dominates but those placed under
   * its arms or right after it.
   */
  #nest(block: number, placing: Placing): Step {
    const { arms, following } = this.#shapeOf(block);
    const placedHere = new Set([following, ...armedBlocks(arms)]);
    const follows = this.#flow.dominators.children(block).filter((each) => !placedHere.has(each));
    return { kind: 'nest', block, follows, placing };
  }

  /** `block`'s lines, then what its last places under its arms or right after it. */
  #code(block: number, placing: Placing): readonly Step[] {
    const end = this.#flow.endOf(block);
    const shape = this.#shapeOf(block);
    const finished = this.#finishedAt(block, shape);
    const steps: Step[] = [];
    this.#entry.instructions.slice(block, end + 1).forEach((instruction, offset) => {
      const at = block + offset;
      const goesOn = at === end ? (finished ?? placing.fallsTo) : at + 1;
      const arms = at === end ? shape.arms : undefined;
      const text = this.#printer.line(instruction, at, this.#edges(placing, goesOn, arms));
      steps.push(textLine(placing, text, at));
    });
    if (shape.arms !== undefined) {
      steps.push(...this.#armsPlaced(shape.arms, placing));
    } else if (finished !== undefined) {
      if (finished === shape.following) {
        steps.push({ kind: 'tree', block: finished, placing });
      } else if (finished !== placing.fallsTo) {
        steps.push(textLine(placing, this.#edge(placing, finished)));
      }
    }
    return steps;
  }

  /** The blocks under `arms`, after the line opening them, and the lines closing them. */
  #armsPlaced(arms: Arms, placing: Placing): readonly Step[] {
    const under = (depth: number): Placing => ({ ...placing, depth });
    if (arms.kind === 'if') {
      return [
        { kind: 'tree', block: arms.whenTrue, placing: under(placing.depth + 1) },
        textLine(placing, '} else {'),
        { kind: 'tree', block: arms.whenFalse, placing: under(placing.depth + 1) },
        textLine(placing, '}'),
      ];
    }
    const labels = under(placing.depth + 1);
    const body = under(placing.depth + 2);
    // Inside a `switch`, finishing a case falls into the next: leaving one is a `break`.
    const leave = (target: number) =>
      target === placing.fallsTo ? 'break;' : this.#edge(placing, target);
    const caseOf = (label: string, target: number): readonly Step[] =>
      arms.under.has(target)
        ? [
            textLine(labels, label),
            { kind: 'tree', block: target, placing: body },
            textLine(body, 'break;'),
          ]
        : [textLine(labels, `${label} ${leave(target)}`)];
    return [
      ...arms.cases.flatMap(({ positions, target }) => caseOf(caseLabels(positions), target)),
      ...(arms.otherwise === undefined
        ? [textLine(labels, 'default: throw unreachableHere();')]
        : caseOf('default:', arms.otherwise)),
      textLine(placing, '}'),
    ];
  }

  /**
   * Where finishing `block`'s last line goes, other than under its arms: on to the next
   * instruction where it goes on, else to the block following it, if one of its labels names one.
   */
  #finishedAt(block: number, { arms, following }: Shape): number | undefined {
    const last = this.#entry.instructions[this.#flow.endOf(block)];
    if (last === undefined || !endsBlock(last)) {
      return this.#flow.endOf(block) + 1;
    }
    return arms === undefined && following !== undefined ? following : undefined;
  }

  /** Where `block`'s last line puts the blocks only it enters, once. */
  #shapeOf(block: number): Shape {
    const end = this.#flow.endOf(block);
    const last = this.#entry.instructions[end];
    const alone = (target: number) =>
      this.#flow.dominators.immediate(target) === block && this.#entries.get(target) === 1;
    if (last === undefined) {
      return { arms: undefined, following: undefined };
    }
    if (!endsBlock(last)) {
      return { arms: undefined, following: alone(end + 1) ? end + 1 : undefined };
    }
    const choice = twoWayOf(last);
    if (choice !== undefined) {
      const { whenTrue, whenFalse } = choice;
      return whenTrue !== whenFalse && alone(whenTrue) && alone(whenFalse)
        ? { arms: { kind: 'if', whenTrue, whenFalse }, following: undefined }
        : { arms: undefined, following: [whenTrue, whenFalse].find(alone) };
    }
    if (last.kind === 'switch') {
      const cases = casesOf(last.targets, last.otherwise);
      const reached = [...cases.map(({ target }) => target), ...optional(last.otherwise)];
      const under = new Set(reached.filter(alone));
      return {
        arms:
          under.size > 0 ? { kind: 'switch', cases, otherwise: last.otherwise, under } : undefined,
        following: undefined,
      };
    }
    return { arms: undefined, following: operandsOf(last).labels.find(alone) };
  }

  /** The edges of a line finishing which goes to `goesOn`, opening `arms` where it has them. */
  #edges(placing: Placing, goesOn: number | undefined, arms: Arms | undefined): Edges {
    const away = (target: number) => this.#edge(placing, target);
    const to = (target: number) => (target === goesOn ? '' : away(target));
    const branch = (condition: string, whenTrue: number, whenFalse: number) =>
      arms?.kind === 'if'
        ? `if (${condition}) {`
        : branchOver(condition, to(whenTrue), to(whenFalse));
    return {
      to,
      away,
      branch,
      dispatch: (position, targets, otherwise) => {
        const choice = twoWayOfSwitch(targets, otherwise);
        if (choice !== undefined) {
          return branch(`(${position} === ${choice.position})`, choice.whenTrue, choice.whenFalse);
        }
        if (arms?.kind === 'switch') {
          return `switch (${position}) {`;
        }
        // Inside a `switch`, finishing a case falls into the next: leaving one is a `break`.
        const leave = (target: number) => (target === goesOn ? 'break;' : away(target));
        const listed = casesOf(targets, otherwise).map(
          ({ positions, target }) => `${caseLabels(positions)} ${leave(target)}`,
        );
        const otherwiseCase =
          otherwise === undefined ? 'throw unreachableHere();' : leave(otherwise);
        return `switch (${position}) { ${listed.join(' ')} default: ${otherwiseCase} }`;
      },
    };
  }

  /** Going on at `target` from where `placing` places code: out of a block, back to a loop, or nowhere. */
  #edge(placing: Placing, target: number): string {
    if (target >= this.#entry.instructions.length) {
      return 'throw unreachableHere();';
    }
    const enclosing = placing.enclosing.findLast((each) => each.target === target);
    if (enclosing === undefined) {
      return unreachable(`No block or loop encloses an edge to ${target}.`);
    }
    const label = labelOf(enclosing);
    this.#used.add(label);
    return enclosing.kind === 'loop' ? `continue ${label};` : `break ${label};`;
  }

  /** The lines placed, indented, each label nothing goes to left out with its block's braces. */
  #rendered(placed: readonly PlacedLine[]): readonly BodyLine[] {
    const indented = (depth: number, text: string) => `${'  '.repeat(depth + 1)}${text}`;
    return placed.flatMap((line): BodyLine[] => {
      if (line.kind === 'text') {
        return [{ text: indented(line.depth, line.text), at: line.at }];
      }
      const label = labelOf(line.enclosing);
      const used = this.#used.has(label);
      const loop = line.enclosing.kind === 'loop';
      if (line.kind === 'closes') {
        return used || loop ? [{ text: indented(line.depth, '}'), at: -1 }] : [];
      }
      const opening = `${used ? `${label}: ` : ''}${loop ? 'for (;;) ' : ''}{`;
      return used || loop ? [{ text: indented(line.depth, opening), at: -1 }] : [];
    });
  }
}

/** `block`'s code inside a labeled block per item of `follows`, the last outermost, each placed after it. */
function nested(block: number, follows: readonly number[], placing: Placing): readonly Step[] {
  const last = follows.at(-1);
  if (last === undefined) {
    return [{ kind: 'code', block, placing }];
  }
  const enclosing: Enclosing = { kind: 'block', target: last };
  const inner: Placing = {
    enclosing: [...placing.enclosing, enclosing],
    fallsTo: last,
    depth: placing.depth + 1,
  };
  return [
    { kind: 'line', line: { kind: 'opens', enclosing, depth: placing.depth } },
    { kind: 'nest', block, follows: follows.slice(0, -1), placing: inner },
    { kind: 'line', line: { kind: 'closes', enclosing, depth: placing.depth } },
    { kind: 'tree', block: last, placing },
  ];
}

/** A step placing `text` at `placing`'s depth, the line of the instruction at `at`, if any. */
function textLine(placing: Placing, text: string, at = -1): Step {
  return { kind: 'line', line: { kind: 'text', text, at, depth: placing.depth } };
}

/** The blocks `arms` place under them. */
function armedBlocks(arms: Arms | undefined): readonly number[] {
  if (arms === undefined) {
    return [];
  }
  return arms.kind === 'if' ? [arms.whenTrue, arms.whenFalse] : [...arms.under];
}

/** The item, if any, as a list. */
function optional(item: number | undefined): readonly number[] {
  return item === undefined ? [] : [item];
}

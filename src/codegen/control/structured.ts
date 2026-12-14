/**
 * An entry's body as blocks and loops (docs/arch/codegen.md, "Control"), for an entry whose control
 * flow is reducible and that runs on no frame record: Ramsey's "Beyond Relooper" (2022) over the
 * entry's blocks (definition/analysis/cfg.ts), so control goes by `break` and `continue` to labels,
 * never through `pc`.
 *
 * - **A block's code is placed where its immediate dominator's is:** after it, nested, so every
 *   edge into it comes from code before it, which a `break` out of a labeled block reaches.
 * - **A block entered once** from the block above it in the dominator tree follows that block's
 *   last line directly; every other block it dominates follows a labeled block of its own wrapped
 *   around the dominator's code, the first in the order innermost (Ramsey's `nodeWithin`).
 * - **A loop's header** opens a `for (;;)` labeled by it: an edge back to it is a `continue`, and
 *   falling off the loop's body goes back to it.
 * - **Finishing a line goes somewhere** (./edges.ts): to the block placed right after it where one
 *   is, else wherever falling off the enclosing block or loop goes; an edge there is nothing.
 * - A label nothing goes to is left out, and its block's braces with it.
 * - The placing runs on a work stack of its own, so a long chain of blocks can't overflow the host's
 *   stack.
 */

import type { ControlFlow } from '../../definition/analysis/cfg.ts';
import { endsBlock, operandsOf } from '../../definition/instructions/instruction.ts';
import type { CodeFunction } from '../../definition/tables/functions.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { type BodyLine, branchOver, type Edges, type LinePrinter } from './edges.ts';

/** A labeled statement enclosing the code being placed: a block, named by the block after it, or a loop, by its header. */
interface Enclosing {
  readonly kind: 'block' | 'loop';
  readonly target: number;
}

/** Where code is placed: what encloses it, where falling off its end goes, and how deep it nests. */
interface Placing {
  readonly enclosing: readonly Enclosing[];
  readonly fallsTo: number | undefined;
  readonly depth: number;
}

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

/** A line placed, with the label it opens or closes, if any. */
interface PlacedLine extends BodyLine {
  readonly label?: { readonly name: string; readonly opens: boolean; readonly loop: boolean };
}

/** `entry`'s body as blocks and loops, over its control flow `flow` (reducible). */
export function structuredBody(
  entry: CodeFunction,
  flow: ControlFlow,
  printer: LinePrinter,
): readonly BodyLine[] {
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

  place(first: Step): readonly BodyLine[] {
    const placed: PlacedLine[] = [];
    const pending: Step[] = [first];
    for (let step = pending.pop(); step !== undefined; step = pending.pop()) {
      if (step.kind === 'line') {
        placed.push(step.line);
      } else {
        // Pushed last first, so they run in their order.
        pending.push(...this.#expand(step).toReversed());
      }
    }
    return this.#withoutUnusedLabels(placed);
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
    const name = `l${block}`;
    const inner: Placing = {
      enclosing: [...placing.enclosing, { kind: 'loop', target: block }],
      fallsTo: block,
      depth: placing.depth + 1,
    };
    return [
      line(placing, `${name}: for (;;) {`, { name, opens: true, loop: true }),
      this.#nest(block, inner),
      line(placing, '}', { name, opens: false, loop: true }),
    ];
  }

  /** `block`'s code within the labeled blocks of every block it dominates but the one following it. */
  #nest(block: number, placing: Placing): Step {
    const following = this.#followingOf(block);
    const follows = this.#flow.dominators.children(block).filter((each) => each !== following);
    return { kind: 'nest', block, follows, placing };
  }

  /** `block`'s lines, then where its last goes on by finishing its line. */
  #code(block: number, placing: Placing): readonly Step[] {
    const end = this.#flow.endOf(block);
    const steps: Step[] = [];
    const finished = this.#finishedAt(block);
    this.#entry.instructions.slice(block, end + 1).forEach((instruction, offset) => {
      const at = block + offset;
      const goesOn = at === end ? (finished ?? placing.fallsTo) : at + 1;
      const text = this.#printer.line(instruction, at, this.#edges(placing, goesOn));
      steps.push(line(placing, text, undefined, at));
    });
    if (finished !== undefined) {
      if (finished === this.#followingOf(block)) {
        steps.push({ kind: 'tree', block: finished, placing });
      } else if (finished !== placing.fallsTo) {
        steps.push(line(placing, this.#edge(placing, finished)));
      }
    }
    return steps;
  }

  /**
   * Where finishing `block`'s last line goes: on to the next instruction where it goes on, else to
   * the block following it, if one of its labels names one.
   */
  #finishedAt(block: number): number | undefined {
    const end = this.#flow.endOf(block);
    const last = this.#entry.instructions[end];
    if (last === undefined || !endsBlock(last)) {
      return end + 1;
    }
    const following = this.#followingOf(block);
    return following !== undefined && operandsOf(last).labels.includes(following)
      ? following
      : undefined;
  }

  /**
   * The block placed right after `block`'s last line: one it dominates that only `block` enters,
   * once, where finishing the line goes or one of its labels names, the first such.
   */
  #followingOf(block: number): number | undefined {
    const end = this.#flow.endOf(block);
    const last = this.#entry.instructions[end];
    if (last === undefined) {
      return undefined;
    }
    const candidates = endsBlock(last) ? operandsOf(last).labels : [end + 1];
    return candidates.find(
      (target) =>
        this.#flow.dominators.immediate(target) === block && this.#entries.get(target) === 1,
    );
  }

  /** The edges of a line finishing which goes to `goesOn`. */
  #edges(placing: Placing, goesOn: number | undefined): Edges {
    const away = (target: number) => this.#edge(placing, target);
    const to = (target: number) => (target === goesOn ? '' : away(target));
    return {
      to,
      away,
      branch: (condition, whenTrue, whenFalse) =>
        branchOver(condition, to(whenTrue), to(whenFalse)),
      dispatch: (position, targets, otherwise) => {
        // Inside a `switch`, finishing a case falls into the next: leaving it is a `break`.
        const leave = (target: number) => (target === goesOn ? 'break;' : away(target));
        // A position going where `otherwise` goes needs no case of its own: `default` takes it.
        const cases = new Map<number, number[]>();
        targets.forEach((target, at) => {
          if (target !== otherwise) {
            cases.set(target, [...(cases.get(target) ?? []), at]);
          }
        });
        const listed = [...cases].map(
          ([target, positions]) =>
            `${positions.map((at) => `case ${at}:`).join(' ')} ${leave(target)}`,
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
    const name = `${enclosing.kind === 'loop' ? 'l' : 'b'}${target}`;
    this.#used.add(name);
    return enclosing.kind === 'loop' ? `continue ${name};` : `break ${name};`;
  }

  #withoutUnusedLabels(placed: readonly PlacedLine[]): readonly BodyLine[] {
    return placed.flatMap(({ text, at, label }) => {
      if (label === undefined || this.#used.has(label.name)) {
        return [{ text, at }];
      }
      if (!label.loop) {
        return [];
      }
      return [{ text: label.opens ? text.replace(`${label.name}: `, '') : text, at }];
    });
  }
}

/** `block`'s code inside a labeled block per item of `follows`, the last outermost, each placed after it. */
function nested(block: number, follows: readonly number[], placing: Placing): readonly Step[] {
  const last = follows.at(-1);
  if (last === undefined) {
    return [{ kind: 'code', block, placing }];
  }
  const name = `b${last}`;
  const inner: Placing = {
    enclosing: [...placing.enclosing, { kind: 'block', target: last }],
    fallsTo: last,
    depth: placing.depth + 1,
  };
  return [
    line(placing, `${name}: {`, { name, opens: true, loop: false }),
    { kind: 'nest', block, follows: follows.slice(0, -1), placing: inner },
    line(placing, '}', { name, opens: false, loop: false }),
    { kind: 'tree', block: last, placing },
  ];
}

/** A step placing `text` at `placing`'s depth. */
function line(placing: Placing, text: string, label?: PlacedLine['label'], at = -1): Step {
  const indented = `${'  '.repeat(placing.depth + 1)}${text}`;
  return {
    kind: 'line',
    line: label === undefined ? { text: indented, at } : { text: indented, at, label },
  };
}

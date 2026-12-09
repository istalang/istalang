/**
 * The field loops of a flow as its code runs them (§11.2): each pass written as its own code, one
 * after another (../layout.ts), then, where the passes are alike (aligned.ts), one run of their
 * code per pass at run time, reading what they differ in by pass from the entry's own items
 * (docs/arch/definition.md, "Field loops"), so a loop's code is as long for any number of fields.
 *
 * - **A pass ends** at a label of its own placed where its code ends, which going on to its loop's
 *   top goes to; a pass is known by its loop's passes it is in, outermost first (`chainsOf`), as a
 *   loop nested in a pass is written once per pass of the outer.
 * - **The loop run at run time** is the first pass's code: a counter counts the passes, starting at
 *   0 where the loop is gone into, and going on from where the first pass ends lets go of what that
 *   pass's registers own, then counts and goes back while passes are left.
 * - **Left as written:** a loop whose passes aren't alike, or whose code isn't one piece per pass,
 *   or a value of whose passes something past the loop reads.
 */

import { operandsOf } from '../../../../definition/instructions/instruction.ts';
import type { Register } from '../../../../definition/operands.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { BlockId, FlowValue, ValueId } from '../../../checker/surface/flow/flow-ir.ts';
import { programModule } from '../../../program/modules.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { ancestorsOf, parentOf } from '../../../syntax/tree/traversal.ts';
import type { FunctionContext } from '../../context.ts';
import type { CodeWriter } from '../../functions/code-writer.ts';
import type { Label } from '../../functions/written-code.ts';
import { chainsOf, type FlowLayout, type PassVisit, passKey } from '../layout.ts';
import type { PassScope } from '../variables.ts';
import { type AlignedPasses, alignedPasses, instructionOf, type WrittenPass } from './aligned.ts';
import { type ComprehensionScope, passesGive } from './comprehensions.ts';
import { leadingLabels, writeRunTimeLoop } from './run-time-loop.ts';

/** What a flow's writer tells its field loops, and does for them. */
export interface LoopHost {
  /** The context of the block being written. */
  readonly context: () => FunctionContext;
  /**
   * Whether the entry is an instance of a generic declaration: only such instances share an entry
   * (tables/folding/), which a loop run at run time is for, and only they run with a closure, whose
   * dictionary holds what its passes read.
   */
  readonly instantiated: boolean;
  /** What finding the comprehension a loop builds reads. */
  readonly comprehensionScope: () => ComprehensionScope;
  /**
   * Drops the code written since `position` and the registers allocated since there were
   * `registers`, the passes a loop run at run time keeps its first of, each value in a register of
   * `asFirst` given the register it maps to.
   */
  readonly keepFirstPass: (rewind: FirstPassKept) => void;
}

/** What a loop run at run time keeps of its passes' code (`LoopHost.keepFirstPass`). */
export interface FirstPassKept {
  readonly position: number;
  readonly registers: Register;
  readonly asFirst: ReadonlyMap<Register, Register>;
}

/** Where a pass's code and registers begin and end. */
interface PassRecord {
  readonly field: string;
  readonly start: number;
  readonly registers: Register;
  end?: { readonly position: number; readonly registers: Register };
}

export class FieldLoops {
  readonly #layout: FlowLayout;
  readonly #host: LoopHost;
  /** Where each pass ends, by its chain (`chainsOf`). */
  readonly #ends = new Map<string, Label>();
  /** The passes of each loop written so far, by its loop's key (`loopKey`). */
  readonly #written = new Map<string, PassRecord[]>();
  /** The loops whose code isn't one piece per pass, by key. */
  readonly #scattered = new Set<string>();
  /** The struct a loop run at run time stored each comprehension's part in, by the part. */
  readonly #comprehended = new Map<ValueId, Register>();
  /** Each variable's pass scope in a block, by the block and the variable's name (`scopeOf`). */
  readonly #scopes = new Map<BlockId, Map<object, PassScope>>();

  constructor(layout: FlowLayout, host: LoopHost) {
    this.#layout = layout;
    this.#host = host;
  }

  /**
   * The passes `block` is in whose loop declares `variable`, each a pass of its own (variables.ts
   * `PassScope`); none for a value no field loop declares.
   */
  scopeOf(block: BlockId, variable: FlowValue): PassScope {
    const passes = this.#layout.passesOf(block);
    if (variable.kind !== 'variable' || passes.length === 0) {
      return '';
    }
    const { name } = variable.entity;
    return memo(
      memo(this.#scopes, block, () => new Map()),
      name,
      () => {
        const context = this.#host.context();
        const { tree } = programModule(context.checker.program, context.module);
        const holders = new Set(ancestorsOf(tree, name));
        return passes
          .filter(({ header }) => holders.has(parentOf(tree, header) ?? header))
          .map(passKey)
          .join('');
      },
    );
  }

  /** The struct a loop run at run time stored `parts`' comprehension's in, if one did. */
  comprehendedInto(parts: readonly ValueId[]): Register | undefined {
    return parts.map((part) => this.#comprehended.get(part)).find((struct) => struct !== undefined);
  }

  /** Notes `block`, about to be written: the passes it begins. */
  entering(block: BlockId): void {
    const { code } = this.#host.context();
    const passes = this.#layout.passesOf(block);
    for (const [depth, visit] of passes.entries()) {
      const loop = loopKey(passes, depth);
      const written = memo(this.#written, loop, () => []);
      const last = written.at(-1);
      const going = last?.field === visit.field && last.end === undefined;
      if (!going && written.some(({ field }) => field === visit.field)) {
        this.#scattered.add(loop);
      } else if (!going) {
        written.push({ field: visit.field, start: code.position, registers: code.registerCount });
      }
    }
  }

  /**
   * Goes on from the block being written to its loop's top `top`, `next` written after it: to the
   * end of its pass, unless that is next. Undefined where no pass the block is in has that top.
   */
  goneToTop(block: BlockId, top: BlockId, next: BlockId | undefined, span: AnchoredSpan): boolean {
    const passes = this.#layout.passesOf(block);
    const depth = passes.findIndex((visit) => visit.top === top);
    if (depth < 0) {
      return false;
    }
    const chain = chainsOf(passes)[depth] ?? unreachable('A chain per pass.');
    if (next === undefined || chainsOf(this.#layout.passesOf(next)).includes(chain)) {
      this.#host.context().code.jump(this.#passEnd(chain), span);
    }
    return true;
  }

  /** Ends the passes `left` is in and `entered` isn't, innermost first: a loop left run at run time. */
  leaving(left: BlockId | undefined, entered: BlockId): void {
    if (left === undefined) {
      return;
    }
    const passes = this.#layout.passesOf(left);
    const staying = new Set(chainsOf(this.#layout.passesOf(entered)));
    const ending = chainsOf(passes).flatMap((chain, depth) => (staying.has(chain) ? [] : [depth]));
    for (const depth of ending.toReversed()) {
      this.#endPass(passes, depth);
    }
  }

  #endPass(passes: readonly PassVisit[], depth: number): void {
    const { code } = this.#host.context();
    const visit = passes[depth] ?? unreachable(`No pass at depth ${String(depth)}.`);
    code.place(this.#passEnd(chainsOf(passes)[depth] ?? ''));
    const loop = loopKey(passes, depth);
    const record = this.#written.get(loop)?.at(-1);
    if (record?.field === visit.field) {
      record.end = { position: code.position, registers: code.registerCount };
    }
    const last = this.#layout.passesOf(visit.next)[depth]?.top !== visit.top;
    if (last && !this.#scattered.has(loop)) {
      this.#runAtRunTime(visit.top, this.#written.get(loop) ?? []);
    }
  }

  #passEnd(chain: string): Label {
    return memo(this.#ends, chain, () => this.#host.context().code.newLabel());
  }

  /** Rewrites the loop whose top is `top`, its passes `written`, run at run time where it can be. */
  #runAtRunTime(top: BlockId, written: readonly PassRecord[]): void {
    const context = this.#host.context();
    const { code, tables } = context;
    const passes = contiguous(written, code);
    const [first] = written;
    const cut = passes?.[0]?.registers.to;
    if (
      !this.#host.instantiated ||
      passes === undefined ||
      first === undefined ||
      cut === undefined
    ) {
      return;
    }
    const scope = { registers: code.registers, types: tables.types.entries, shared: code.result };
    const aligned = alignedPasses(passes, scope);
    if (aligned === undefined || entersInside(aligned)) {
      return;
    }
    const asFirst = asFirstRegisters(aligned);
    const inLoop = (block: BlockId) =>
      this.#layout.passesOf(block).some((visit) => visit.top === top);
    const { owns } = aligned;
    const gives = passesGive(this.#host.comprehensionScope(), { owns, asFirst, inLoop });
    if (gives.kind === 'more') {
      return;
    }
    this.#host.keepFirstPass({ position: first.start, registers: cut, asFirst });
    const comprehension = gives.kind === 'comprehension' ? gives.comprehension : undefined;
    const struct = writeRunTimeLoop(context, aligned, comprehension);
    for (const part of struct === undefined ? [] : (comprehension?.parts ?? [])) {
      this.#comprehended.set(part, struct as Register);
    }
  }
}

/** The key of the loop of the pass at `depth`: the passes it is in, and its top. */
function loopKey(passes: readonly PassVisit[], depth: number): string {
  const outer = depth === 0 ? '' : (chainsOf(passes)[depth - 1] ?? '');
  return `${outer}<${String(passes[depth]?.top)}>`;
}

/** The passes `written`, where each ended where the next began; else undefined. */
function contiguous(
  written: readonly PassRecord[],
  code: CodeWriter,
): readonly WrittenPass[] | undefined {
  const passes = written.map((record, at): WrittenPass | undefined => {
    const { end } = record;
    const next = written[at + 1];
    const joined =
      end !== undefined &&
      (next === undefined || (next.start === end.position && next.registers === end.registers));
    return joined
      ? {
          code: code.writtenSince(record.start).slice(0, end.position - record.start),
          registers: { from: record.registers, to: end.registers },
        }
      : undefined;
  });
  return passes.length > 0 && passes.every((pass) => pass !== undefined)
    ? (passes as readonly WrittenPass[])
    : undefined;
}

/** Whether the first pass's code goes back to where it begins, which then counts from 0 again. */
function entersInside({ passes: [body = []] }: AlignedPasses): boolean {
  const entries = new Set(
    leadingLabels(body).flatMap((each) => ('placed' in each ? [each.placed.id] : [])),
  );
  return body.some(
    (each) =>
      !('placed' in each) &&
      operandsOf(instructionOf(each)).labels.some((label) => entries.has(label)),
  );
}

/** Each later pass's own register mapped to the first pass's it stands for. */
function asFirstRegisters({ owns }: AlignedPasses): ReadonlyMap<Register, Register> {
  const [first = [], ...others] = owns;
  return new Map(
    others.flatMap((own) =>
      own.map((register, at): [Register, Register] => [register, first[at] ?? register]),
    ),
  );
}

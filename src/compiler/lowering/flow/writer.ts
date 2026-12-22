/**
 * Writing a flow (checker surface/flow/flow-ir.ts) as an entry's code: lowering reads the order a
 * body runs in and what it releases where from its flow, and maps each operation and exit to the
 * instructions it is (operations.ts, exits.ts), in the blocks' order (layout.ts).
 *
 * - **One register per value.** A variable's is its declaring name's at its type (variables.ts),
 *   shared by every flow the entry writes; a field loop's passes bind one name to several types,
 *   so each pass has its own. A read of a variable at a name is the variable's register, which
 *   nothing releases. Any other value gets the register its operation gave: owning what it made, or
 *   borrowing the part it read. A read something may change before its last use holds a copy of
 *   its own instead (checker surface/flow/held-reads.ts).
 * - **Ownership** (docs/arch/definition.md, "Holders"). A value used once is moved where an
 *   instruction takes it (`CodeWriter.take`); a variable, or a value used twice, is copied. Writing
 *   a variable lets go of what it held first. A value's release lets go of its register and of
 *   what its operation allocated beside it (`extras`), which nothing else took.
 * - **A variable lets go at its last use** (life-ends.ts), unless its type may reach a disposable,
 *   which lets go at its block's end (§16); its block's end lets go of it again, of nothing.
 * - **A flow returns** from the entry; a default's or an initializer's written inline gives its
 *   value instead, where its root returns it, then goes on past it (flow-end.ts).
 * - **Each block is written inside the passes of the field loops it is in** (§11.2), so its calls
 *   close and its nested functions are keyed there: through a context of its own, derived from the
 *   flow's for those passes (`FunctionContext.inFieldPasses`), never one swapped in and back.
 * - **A pass's code stands alone:** a variable it declares is its own (variables.ts `PassScope`),
 *   what writing that variable allocated beside it too, and going on to its loop's top goes to its
 *   end (field-loops/), which may run the loop's passes as one code at run time.
 */

import type { Place } from '../../../definition/instructions/places.ts';
import type { Register } from '../../../definition/operands.ts';
import { handlerBy } from '../../../foundation/structures/kind-table.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { referenceParameters } from '../../checker/surface/flow/flow-graph.ts';
import type {
  BlockId,
  FlowBlock,
  FlowFunction,
  FlowValue,
  Operation,
  ValueId,
} from '../../checker/surface/flow/flow-ir.ts';
import { heldReads, readFactsOf } from '../../checker/surface/flow/held-reads.ts';
import { type FlowUses, usesOf, writeCountOf } from '../../checker/surface/flow/uses.ts';
import type { ParameterSlot, Type } from '../../checker/types/type/index.ts';
import type { NumericSource } from '../../syntax/expressions/literals/numbers.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { FunctionContext, TypedValue } from '../context.ts';
import type { Label } from '../functions/code/written-code.ts';
import { exitWriters } from './exits.ts';
import { FieldLoops } from './field-loops/index.ts';
import { type FlowEnd, givenInline } from './flow-end.ts';
import { type FlowLayout, layoutOf } from './layout.ts';
import { LastUses } from './life-ends.ts';
import { operationWriters } from './operations.ts';
import { nameExtras, nameValue } from './value-keys.ts';
import {
  concreteType,
  declaringWrites,
  knownVariableRegister,
  type PassScope,
  type ScopedVariable,
  variableRegister,
  variableType,
  writeCell,
} from './variables.ts';
import { FlowWaits } from './waits/index.ts';

/**
 * Writes `flow`, its parameters in `parameters`, which its signature's `slots` say how each is
 * passed, its root's value given as `end` says.
 */
export function writeFlow(
  context: FunctionContext,
  flow: FlowFunction,
  {
    parameters,
    slots,
    end,
  }: {
    readonly parameters: readonly Register[];
    readonly slots: readonly Pick<ParameterSlot, 'passing'>[];
    readonly end: FlowEnd;
  },
): void {
  const writer = new FlowWriter(context, flow, end, referenceParameters(flow, slots));
  for (const [index, register] of parameters.entries()) {
    writer.bind(flow.parameters[index] ?? unreachable(`No parameter ${index}.`), register);
  }
  writer.write();
}

export class FlowWriter {
  /** The flow's own context, outside every field pass. */
  readonly #context: FunctionContext;
  /** Each block's context: the flow's, inside the field passes the block runs in (§11.2). */
  readonly #contexts = new Map<BlockId, FunctionContext>();
  readonly flow: FlowFunction;
  readonly end: FlowEnd;
  readonly #layout: FlowLayout;
  readonly #registers = new Map<ValueId, Register>();
  /** The values whose register is another's, a variable's read at a name: nothing releases them. */
  readonly #aliases = new Set<ValueId>();
  /** What each value's operations allocated beside it, by the value and the pass scope it is in. */
  readonly #extras = new Map<string, readonly Register[]>();
  readonly #labels = new Map<BlockId, Label>();
  /** The field loops being written, and the comprehensions those run at run time built. */
  readonly loops: FieldLoops;
  /** How many registers the entry had where each block written so far began. */
  readonly #started = new Map<BlockId, number>();
  readonly #uses: FlowUses;
  readonly waits: FlowWaits;
  /** The reads that hold their value (checker surface/flow/held-reads.ts). */
  readonly #held: ReadonlySet<ValueId>;
  /** Where variables let go at their last use (life-ends.ts). */
  readonly #lastUses: LastUses;
  /** The writes of a variable living in a cell that make its cell (variables.ts). */
  readonly declaring: ReadonlySet<Operation>;
  /** A value converted into the field a key of several names names, by the value it converts. */
  readonly keyed = new Map<
    ValueId,
    { readonly from: ValueId; readonly numeric: NumericSource | undefined }
  >();
  #block: BlockId = 0;
  readonly #after: Label;

  constructor(
    context: FunctionContext,
    flow: FlowFunction,
    end: FlowEnd,
    references: ReadonlySet<ValueId>,
  ) {
    this.#context = context;
    this.flow = flow;
    this.end = end;
    const facts = readFactsOf(flow, context.checker, references);
    this.#held = heldReads(flow, facts);
    this.#lastUses = new LastUses(flow, facts, {
      inline: end.kind !== 'return',
      context: () => this.context,
      registerOf: (variable) => this.#knownRegister(variable),
      typeOf: (variable) => this.recordedTypeOf(variable),
      holds: (value) => this.holds(value),
    });
    this.#after = context.code.newLabel();
    this.#layout = layoutOf(flow);
    this.declaring = declaringWrites(flow);
    this.#uses = usesOf(flow);
    this.waits = new FlowWaits(flow);
    this.loops = new FieldLoops(this.#layout, {
      context: () => this.context,
      instantiated: this.#context.substitution().size > 0,
      comprehensionScope: {
        flow,
        contextOf: (block) => this.#contextOf(block),
        values: this.#registers,
        reads: this.#uses.reads,
        registerOf: (value) => this.registerOf(value),
      },
    });
  }

  /** The context the block being written reads (`#contexts`). */
  get context(): FunctionContext {
    return this.#contextOf(this.#block);
  }

  #contextOf(block: BlockId): FunctionContext {
    return memo(this.#contexts, block, () =>
      this.#context.inFieldPasses(this.#layout.passesOf(block)),
    );
  }

  write(): void {
    const { code } = this.#context;
    const first = code.registerCount;
    const { order } = this.#layout;
    for (const [position, block] of order.entries()) {
      this.loops.leaving(order[position - 1], block);
      this.#block = block;
      this.loops.entering(block);
      code.place(this.labelOf(block));
      this.#started.set(block, code.registerCount);
      this.#writeBlock(this.flow.blocks[block] as FlowBlock);
    }
    code.place(this.#after);
    if (this.end.kind !== 'return') {
      givenInline(code, this.end, first, this.flow.root.span);
    }
    const last = this.flow.blocks[order.at(-1) ?? 0]?.exit;
    if (this.end.kind === 'return' && last?.kind === 'stop') {
      code.emit({ kind: 'unreachable', span: this.flow.root.span });
    }
  }

  #writeBlock({ operations, exit }: FlowBlock): void {
    this.#lastUses.entering(this.#block, this.flow.root.span);
    for (const [index, operation] of operations.entries()) {
      const { code } = this.context;
      const first = code.registerCount;
      writerOf(operation)(this, operation);
      const registers = code.registersSince(first);
      const own = 'into' in operation ? operation.into : undefined;
      const value = own === undefined ? undefined : this.#knownRegister(own);
      const extras = registers.filter(
        (register) => register !== value && !code.isBorrowed(register) && !this.#isValues(register),
      );
      if (own === undefined) {
        code.letGo(extras, operation.site.span);
      } else if (extras.length > 0) {
        const key = this.#extrasKey(own);
        nameExtras(this.context, operation.site, extras);
        this.#extras.set(key, [...(this.#extras.get(key) ?? []), ...extras]);
      }
      this.#lastUses.after({ block: this.#block, index }, operation.site.span);
    }
    exitWriters[exit.kind](this, exit as never);
  }

  /** Whether some value lives in `register`, a variable's or what a future gave included. */
  #isValues(register: Register): boolean {
    return (
      this.context.variables.isVariable(register) ||
      [...this.#registers.values()].includes(register) ||
      this.waits.holdsGiven(register)
    );
  }

  // Values.

  valueOf(value: ValueId): FlowValue {
    return this.flow.values[value] ?? unreachable(`No value ${value} in the flow.`);
  }

  /**
   * `value`'s type as the pass being written reads it: a variable's as its body declares it there,
   * as one name holds each pass's field in a field loop (§11.2).
   */
  typeOf(value: ValueId): Type {
    return this.recordedTypeOf(value) ?? unreachable(`Value ${value} was never checked.`);
  }

  /** `value`'s type as `typeOf` reads it; undefined where checking recorded none. */
  recordedTypeOf(value: ValueId): Type | undefined {
    const flowValue = this.valueOf(value);
    return flowValue.kind === 'variable'
      ? variableType(this.context, flowValue.entity.name, flowValue.type)
      : flowValue.type && concreteType(this.context, flowValue.type);
  }

  /** `value`'s register, and its type. */
  typed(value: ValueId): TypedValue {
    return { register: this.registerOf(value), type: this.typeOf(value) };
  }

  /**
   * `value`'s register: a parameter's, its variable's at the type the pass being written reads it
   * as, or the one its operation gave.
   */
  registerOf(value: ValueId): Register {
    const known = this.#registers.get(value);
    if (known !== undefined) {
      return known;
    }
    const variable =
      this.#variableAt(value) ?? unreachable(`Value ${value} is read before anything gave it.`);
    const register = variableRegister(this.context, variable);
    this.context.code.pin(register);
    return register;
  }

  /** `value`'s register where it has one already, as `registerOf` finds it. */
  #knownRegister(value: ValueId): Register | undefined {
    const variable = this.#variableAt(value);
    return (
      this.#registers.get(value) ??
      (variable === undefined ? undefined : knownVariableRegister(this.context, variable))
    );
  }

  /** The variable `value` is a read of, at its type and pass scope where written; else undefined. */
  #variableAt(value: ValueId): ScopedVariable | undefined {
    const flowValue = this.valueOf(value);
    return flowValue.kind === 'variable'
      ? { value: flowValue, type: this.typeOf(value), scope: this.#passScope(flowValue) }
      : undefined;
  }

  #passScope(variable: FlowValue): PassScope {
    return this.loops.scopeOf(this.#block, variable);
  }

  /** The key `value`'s extras are kept by: its own, in the pass scope it is in. */
  #extrasKey(value: ValueId): string {
    return `${value}${this.#passScope(this.valueOf(value))}`;
  }

  /** Makes `register` `value`'s; a variable's, or a value read twice, is copied where taken. */
  bind(value: ValueId, register: Register): void {
    this.#registers.set(value, register);
    nameValue(this.context, this.valueOf(value), register);
    if (this.valueOf(value).kind === 'variable' || (this.#uses.reads.get(value)?.length ?? 0) > 1) {
      this.context.code.pin(register);
    }
  }

  /** Whether the read into `value` holds what it reads (checker surface/flow/held-reads.ts). */
  holds(value: ValueId): boolean {
    return this.#held.has(value);
  }

  /** Makes `value` the variable's read `register` is, which nothing releases. */
  alias(value: ValueId, register: Register): void {
    this.#registers.set(value, register);
    this.#aliases.add(value);
  }

  /**
   * `value` given `produced` by `operation`: a temporary's own register, or written into its
   * variable, which lets go of what it held first; into its cell, made anew where `operation`
   * declares it (variables.ts).
   */
  define(value: ValueId, produced: Register, span: AnchoredSpan, operation?: Operation): void {
    const flowValue = this.valueOf(value);
    const { code } = this.context;
    if (flowValue.kind !== 'variable') {
      this.#defineTemporary(value, produced, span);
      return;
    }
    const register = this.registerOf(value);
    if (register === produced) {
      return;
    }
    if (code.typeOf(register).kind === 'reference') {
      const place: Place = { root: { kind: 'reference', register }, path: [] };
      code.emit({ kind: 'store', span, place, value: code.take(produced, span) });
      return;
    }
    if (flowValue.inCell) {
      const declares = operation !== undefined && this.declaring.has(operation);
      writeCell(code, { cell: register, produced, declares }, span);
      return;
    }
    code.letGo([register], span);
    code.emit({ kind: 'move', span, dst: register, src: code.take(produced, span) });
  }

  /**
   * A temporary given `produced`: its own register where nothing else is in it; else a register of
   * its own `produced` is moved or copied into, the one register of a value several paths give.
   */
  #defineTemporary(value: ValueId, produced: Register, span: AnchoredSpan): void {
    const { code } = this.context;
    const known = this.#registers.get(value);
    if (known === produced) {
      return;
    }
    const shared = writeCountOf(this.flow, value) > 1;
    if (known === undefined && !shared && this.#held.has(value) && code.isBorrowed(produced)) {
      this.bind(value, code.copy(produced, span));
      return;
    }
    if (known === undefined && !shared && !this.#isValues(produced)) {
      this.bind(value, produced);
      return;
    }
    const register = known ?? code.allocate(code.typeOf(produced));
    if (known === undefined) {
      this.bind(value, register);
    }
    // A path may give it twice, as `a and b` gives `a` first: the second ends the first.
    const taken = code.take(produced, span);
    code.letGo([register], span);
    code.emit({ kind: 'move', span, dst: register, src: taken });
  }

  /**
   * Of `values`, those a scope's end lets go of: none a last use let go of already, on every path
   * that gave it a value (life-ends.ts).
   */
  endingAtScope(values: readonly ValueId[]): readonly ValueId[] {
    return values.filter((value) => !this.#lastUses.endsAtLastUse(value));
  }

  /**
   * Of `reads`, the reads of variables at a name a release lists (`namedReads`), those its end lets
   * go of: held, in a register of their own, and let go of at no last use (life-ends.ts).
   */
  heldReadsEnding(reads: readonly ValueId[]): readonly ValueId[] {
    return reads.filter((read) => this.#lastUses.endsAtRelease(read));
  }

  /** The registers `values` end: each one's register and its extras. */
  registersEnding(values: readonly ValueId[]): readonly Register[] {
    const registers = values.flatMap((value) => {
      const known = this.#aliases.has(value) ? undefined : this.#knownRegister(value);
      return known === undefined
        ? []
        : [known, ...(this.#extras.get(this.#extrasKey(value)) ?? [])];
    });
    return [...new Set(registers)];
  }

  // Blocks.

  labelOf(block: BlockId): Label {
    return memo(this.#labels, block, () => this.context.code.newLabel());
  }

  /**
   * Goes on to `block`: the next pass where it is a field loop's top. Going back to a block written
   * already closes a loop, whose next turn starts with none of this turn's temporaries, so they are
   * let go of first: overwriting a register ends nothing. A jump to the block written next stays,
   * which the optimizer deletes (compiler/optimizer/transformations/jumps.ts).
   */
  goTo(block: BlockId, span: AnchoredSpan): void {
    const target = this.#layout.towards(this.#block, block);
    const started = this.#started.get(target);
    if (started !== undefined) {
      const { code, variables } = this.context;
      const turns = code.registersSince(started).filter((each) => !variables.isVariable(each));
      code.letGo(turns, span);
    }
    if (!this.loops.goneToTop(this.#block, block, span)) {
      this.context.code.jump(this.labelOf(target), span);
    }
  }

  /** Jumps to `block` from code written before the next block begins, as a landing is. */
  jumpTo(block: BlockId, span: AnchoredSpan): void {
    this.context.code.jump(this.labelOf(block), span);
  }

  /** Where the field loop whose top is being written goes first. */
  firstPass(): BlockId {
    return this.#layout.firstOf(this.#block);
  }

  /** Goes on past the flow, its root's value given into `end.into`. */
  leave(span: AnchoredSpan): void {
    this.context.code.jump(this.#after, span);
  }
}

function writerOf(operation: Operation): (writer: FlowWriter, operation: Operation) => void {
  return handlerBy('op', operationWriters, operation);
}

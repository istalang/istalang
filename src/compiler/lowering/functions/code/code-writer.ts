/**
 * Writing one code entry (docs/arch/definition.md, "Frames"): its typed registers, its
 * instructions, the labels its jumps name, and where it ends.
 *
 * - **Every register is typed when allocated,** owning or borrowed, and never reused, so a
 *   register's meaning never changes within the code lowering writes. What a register holds is
 *   named once (`keys`, register-keys.ts), spelled only for a register a park keeps.
 * - **One way out.** A `return` moves its value into the entry's result register and jumps to the
 *   epilogue, which lets go of everything still owned and returns it; a stopped execution's `park`
 *   lands on the stop epilogue, which lets go of everything and stops. Both are written once, at
 *   `finish`, when every register is known, so no path can forget one (ir-first design, decision 5).
 *   Letting go of an empty register does nothing, so the epilogues list every owning register.
 * - **A let-go names only registers that own** (definition/analysis/forward.ts `registerClassOf`):
 *   no borrowed one, no plain one, whose holders nothing counts, and no transient's, whose cell the
 *   runtime keeps; the type table says a type's lifetime class.
 * - An instruction is written at the span of the syntax it stands for, and finishing turns every
 *   span into its module's text positions, the one place lowering does.
 * - **A jump names its label** until finishing, which turns each into the position it is placed at
 *   (written-code.ts).
 * - **Code is only appended to;** what a field loop run at run time drops of it (`drop`), finishing
 *   leaves out (written-code.ts `DroppedCode`). One rewrite stands apart: a register let go of at
 *   its last use (`letGoAtLastUse`) right after a `copy` out of it, which no path joins between and
 *   nothing reads it or a borrow of it in, moves instead, the copy its last holder (proposal 25B,
 *   rule 3).
 * - **Its own items** are what its field loops run at run time read by pass (`ownSlot`), one slot
 *   per distinct column.
 */

import { registerClassOf } from '../../../../definition/analysis/forward.ts';
import { encodeJson } from '../../../../definition/formats/codec.ts';
import type { Instruction } from '../../../../definition/instructions/instruction.ts';
import type { Register } from '../../../../definition/operands.ts';
import type { DictionaryItem } from '../../../../definition/tables/dictionaries.ts';
import type { RegisterEntry } from '../../../../definition/tables/functions.ts';
import type { TypeReference } from '../../../../definition/tables/types.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Span } from '../../../../foundation/text/span.ts';
import { type AnchoredSpan, type SegmentBases, spanIn } from '../../../syntax/tree/positions.ts';
import type { TypeTable } from '../../tables/type-table/index.ts';
import { LastUseMoves } from './last-use-moves.ts';
import { type LazyKey, RegisterKeys } from './register-keys.ts';
import {
  type CodeRange,
  DroppedCode,
  type Jumping,
  type Label,
  placedCode,
  type Written,
  type WrittenInstruction,
} from './written-code.ts';

const intType: TypeReference = { kind: 'primitive', name: 'Int' };

export const boolType: TypeReference = { kind: 'primitive', name: 'Bool' };

/** A code entry's code as written, with the source each instruction stands for. */
interface WrittenCode {
  readonly registers: RegisterEntry[];
  /** What each register holds, as `keys` named it. */
  readonly keys: readonly (LazyKey | undefined)[];
  readonly instructions: Instruction[];
  readonly spans: Span[];
  readonly items: DictionaryItem[] | undefined;
}

export class CodeWriter {
  readonly #code: Written[] = [];
  readonly #registers: RegisterEntry[] = [];
  /** What each register holds, named for a park keeping it. */
  readonly keys = new RegisterKeys();
  #labels = 0;
  readonly #pinned = new Set<Register>();
  readonly #taken = new Set<Register>();
  readonly #transients = new Set<Register>();
  readonly #moves = new LastUseMoves();
  readonly #items: DictionaryItem[] = [];
  readonly #slots = new Map<string, number>();
  readonly #dropped = new DroppedCode();
  readonly #types: Pick<TypeTable, 'lifetimeOf'>;
  #result: Register | undefined;
  readonly #resultType: TypeReference;
  readonly #epilogue: Label;
  readonly #stopEpilogue: Label;
  #returns: boolean;
  #parks = 0;

  /** A writer of an entry giving values of `result`, `types` saying its types' lifetime classes. */
  constructor(result: TypeReference, types: Pick<TypeTable, 'lifetimeOf'>) {
    this.#resultType = result;
    this.#types = types;
    this.#epilogue = this.newLabel();
    this.#stopEpilogue = this.newLabel();
    this.#returns = false;
  }

  /** A fresh register owning values of `type`. */
  allocate(type: TypeReference): Register {
    this.#registers.push({ type, borrowed: false });
    return this.#registers.length - 1;
  }

  /** A fresh register borrowing values of `type`, holding none. */
  borrow(type: TypeReference): Register {
    this.#registers.push({ type, borrowed: true });
    return this.#registers.length - 1;
  }

  /** How many `park`s it wrote so far, which tells synthesized code's sites apart (keep-keys.ts). */
  get parks(): number {
    return this.#parks;
  }

  /** How many registers are allocated so far. */
  get registerCount(): number {
    return this.#registers.length;
  }

  /** The register the entry's value is returned from, once a `return` allocated it. */
  get result(): Register | undefined {
    return this.#result;
  }

  /** How much code is written so far: where the next instruction or label goes. */
  get position(): number {
    return this.#code.length;
  }

  /** The code written in `range`, less what was dropped of it. */
  writtenIn(range: CodeRange): readonly Written[] {
    return this.#dropped.kept(this.#code, range);
  }

  /** Each register allocated so far, by number. */
  get registers(): readonly RegisterEntry[] {
    return this.#registers;
  }

  /** Writes `code`, as written elsewhere already. */
  append(code: readonly Written[]): void {
    this.#code.push(...code);
  }

  /**
   * Drops the code written in `range` and `registers`, which nothing written after refers to but to
   * let go of them, a let-go of nothing (written-code.ts).
   */
  drop(range: CodeRange, registers: readonly Register[]): void {
    this.#dropped.add(range, registers);
  }

  /** The slot of the entry's own items holding `item`: one slot per distinct item. */
  ownSlot(item: DictionaryItem): number {
    return memo(this.#slots, encodeJson(item), () => this.#items.push(item) - 1);
  }

  /** The registers allocated since there were `first`, until there were `until`, none dropped. */
  registersSince(first: number, until = this.#registers.length): readonly Register[] {
    return Array.from({ length: until - first }, (_, at) => first + at).filter(
      (register) => !this.#dropped.has(register),
    );
  }

  typeOf(register: Register): TypeReference {
    return this.#registers[register]?.type ?? unreachable(`No register ${register}.`);
  }

  isBorrowed(register: Register): boolean {
    return this.#registers[register]?.borrowed === true;
  }

  emit(instruction: WrittenInstruction): void {
    this.#moves.noted(instruction, (register) => this.isBorrowed(register));
    this.#code.push(instruction);
  }

  /** A fresh register owning another holder of `src`'s value. */
  copy(src: Register, span: AnchoredSpan): Register {
    const dst = this.allocate(this.typeOf(src));
    this.emit({ kind: 'copy', span, dst, src });
    return dst;
  }

  /** A fresh register owning `clone`'s holder of `src`'s value: an O(1) share (proposal 25B). */
  cloned(src: Register, span: AnchoredSpan): Register {
    const dst = this.allocate(this.typeOf(src));
    this.emit({ kind: 'copy', span, dst, src, cause: 'clone' });
    return dst;
  }

  /**
   * Notes that `register` is read again after any one use: a variable's, or a value used twice, so
   * taking it copies it (`take`).
   */
  pin(register: Register): void {
    this.#pinned.add(register);
  }

  /**
   * A register owning `src`'s value, for an instruction moving it in: `src` itself, moved out, when
   * it owns a value used once; else a copy. Taking one register twice is a bug in lowering.
   */
  take(src: Register, span: AnchoredSpan): Register {
    if (this.isBorrowed(src) || this.#pinned.has(src)) {
      return this.copy(src, span);
    }
    if (this.#taken.has(src)) {
      unreachable(`Register ${src} is moved out twice.`);
    }
    this.#taken.add(src);
    return src;
  }

  /** Whether `register` holds a transient's cell, which the runtime keeps for its call (§7.1). */
  isTransient(register: Register): boolean {
    return this.#transients.has(register);
  }

  /** Lets go of what `registers` own; borrowed ones and transients' cells own nothing. */
  letGo(registers: readonly Register[], span: AnchoredSpan): void {
    const owning = this.#owningOf(registers);
    if (owning.length > 0) {
      this.emit({ kind: 'letGo', span, registers: owning });
    }
  }

  /**
   * Lets go of what `registers` own at their last use: nothing reads them after, on any path, until
   * written again. One just copied out of is moved out of instead (the banner); one taken, moved
   * out already, owns nothing.
   */
  letGoAtLastUse(registers: readonly Register[], span: AnchoredSpan): void {
    const owning = this.#owningOf(registers).filter(
      (register) => !(this.#taken.has(register) || this.#movedAtLastUse(register)),
    );
    if (owning.length > 0) {
      this.emit({ kind: 'letGo', span, registers: owning, lastUse: true });
    }
  }

  /** Makes the last `copy` out of `register`, at its last use, a move (last-use-moves.ts); whether it did. */
  #movedAtLastUse(register: Register): boolean {
    const at = this.#moves.copyToMove(this.#code, register);
    const copy = at === undefined ? undefined : this.#code[at];
    // A `clone`'s copy stays one: it causes the copies later writes of the value's parts pay,
    // parts it may share with what it came from (a rest's, a map entry's), which a move would
    // leave with no cause (§7.2; the checker's unneeded `clone`, copies/clone-uses.ts, says where
    // it is none). Outside a test build the copy only adds a holder, the source's let-go following.
    if (
      at === undefined ||
      copy === undefined ||
      'placed' in copy ||
      copy.kind !== 'copy' ||
      copy.cause === 'clone'
    ) {
      return false;
    }
    this.#code[at] = { ...copy, kind: 'move' };
    return true;
  }

  /** Of `registers`, once each, those a let-go lets go of: owning, neither dropped nor a transient's. */
  #owningOf(registers: readonly Register[]): Register[] {
    const lifetimeOf = (reference: TypeReference) => this.#types.lifetimeOf(reference);
    return [...new Set(registers)].filter((register) => {
      const entry = this.#registers[register];
      return (
        entry !== undefined &&
        !this.#dropped.has(register) &&
        registerClassOf(entry, this.#transients.has(register), lifetimeOf) === 'owning'
      );
    });
  }

  /** A constant of the table, in a fresh register of `type`. */
  constant(constant: number, type: TypeReference, span: AnchoredSpan): Register {
    const dst = this.allocate(type);
    this.emit({ kind: 'constant', span, dst, constant });
    return dst;
  }

  /** Borrows element `index` of the tuple in `src`, of `type`. */
  tupleItem(src: Register, index: number, type: TypeReference, span: AnchoredSpan): Register {
    const dst = this.borrow(type);
    this.emit({ kind: 'tupleItem', span, dst, src, index });
    return dst;
  }

  /** Borrows field `field` of the struct in `src`, of `type`. */
  structField(src: Register, field: number, type: TypeReference, span: AnchoredSpan): Register {
    const dst = this.borrow(type);
    this.emit({ kind: 'structField', span, dst, src, field });
    return dst;
  }

  /** Borrows field `field` of variant `variant` of the enum value in `src`, of `type`. */
  variantField(
    src: Register,
    { variant, field }: { readonly variant: number; readonly field: number },
    type: TypeReference,
    span: AnchoredSpan,
  ): Register {
    const dst = this.borrow(type);
    this.emit({ kind: 'variantField', span, dst, src, variant, field });
    return dst;
  }

  /** Whether the values in `left` and `right` are equal, by the built-in `==`. */
  equal(left: Register, right: Register, span: AnchoredSpan): Register {
    const dst = this.allocate(boolType);
    this.emit({ kind: 'equal', span, dst, left, right });
    return dst;
  }

  newLabel(): Label {
    this.#labels += 1;
    return { id: this.#labels };
  }

  /** Places `label` at the next instruction. */
  place(label: Label): void {
    this.#code.push({ placed: label });
  }

  jump(target: Label, span: AnchoredSpan): void {
    this.#emitJumping({ kind: 'jump', span, target: 0 }, target);
  }

  branch(condition: Register, whenTrue: Label, whenFalse: Label, span: AnchoredSpan): void {
    this.emit({ kind: 'branch', span, condition, whenTrue: whenTrue.id, whenFalse: whenFalse.id });
  }

  /** Jumps to `target` when the call gave parameter `parameter`, skipping its default (§6.1). */
  given(parameter: Register, target: Label, span: AnchoredSpan): void {
    this.#emitJumping({ kind: 'given', span, parameter, target: 0 }, target);
  }

  /**
   * Another holder of the instance's value of the context constant `name` into `dst`, and a jump to
   * `target` once it has made one; while it hasn't, on to make it (§7.1).
   */
  contextConstant(dst: Register, name: string, target: Label, span: AnchoredSpan): void {
    this.#emitJumping({ kind: 'contextConstant', span, dst, name, target: 0 }, target);
  }

  /**
   * Borrows into `dst`, a transient's cell register, the cell of a call this one is nested in, of
   * the same function, and jumps to `target`; where none has one, on to make it (§7.1).
   */
  transient(dst: Register, target: Label, span: AnchoredSpan): void {
    this.#transients.add(dst);
    // Its key is its variable's, which finishing the entry spells (code-entry.ts).
    this.#emitJumping({ kind: 'transient', span, dst, target: 0, key: '' }, target);
  }

  /**
   * Where a function is bound to the entry's slot (§18): what it gives for the parameters, of
   * `given`, in a fresh register, which `answered` makes the entry's result, returned through the
   * epilogue; else on to the body.
   */
  rebound(
    span: AnchoredSpan,
    { passed, given }: { readonly passed: readonly Register[]; readonly given: TypeReference },
    answered: (dst: Register) => Register,
  ): void {
    const dst = this.allocate(given);
    const landing = this.newLabel();
    const body = this.newLabel();
    this.emit({ kind: 'rebound', span, dst, arguments: [...passed], landing: landing.id });
    this.jump(body, span);
    this.place(landing);
    this.return(answered(dst), span);
    this.place(body);
  }

  /**
   * Jumps by the variant of the enum value in `value`: `targets[i]` for variant i (§4.5). An enum of
   * no variants, an `any` type nothing was converted into, has no value: the switch goes to
   * `otherwise`, or is unreachable.
   */
  switch(value: Register, targets: readonly Label[], span: AnchoredSpan, otherwise?: Label): void {
    if (targets.length === 0) {
      if (otherwise === undefined) {
        this.emit({ kind: 'unreachable', span });
      } else {
        this.jump(otherwise, span);
      }
      return;
    }
    this.emit({
      kind: 'switch',
      span,
      value,
      targets: targets.map(({ id }) => id),
      ...(otherwise === undefined ? {} : { otherwise: otherwise.id }),
    });
  }

  /**
   * Parks the running execution at `site` (§14), keeping what finishing finds its code needs
   * (code-entry.ts); the position the wait was decided for, once unparked. A stop lands on the stop
   * epilogue.
   */
  park({ site, waypoint }: { site: string; waypoint: string | undefined }, span: AnchoredSpan) {
    this.#parks += 1;
    const dst = this.allocate(intType);
    const stop = this.#stopEpilogue.id;
    const named = waypoint === undefined ? {} : { waypoint };
    this.emit({ kind: 'park', span, dst, stop, ...named, site, keeps: [] });
    return dst;
  }

  /** Returns `value`'s value from the entry, through its epilogue. */
  return(value: Register, span: AnchoredSpan): void {
    this.#returns = true;
    this.#result ??= this.allocate(this.#resultType);
    this.emit({ kind: 'move', span, dst: this.#result, src: this.take(value, span) });
    this.jump(this.#epilogue, span);
  }

  /**
   * The code written, at text positions in `tree`, the module of the entry, its epilogues placed
   * at `span`. Throws when a jump names a label nothing placed, a bug in lowering.
   */
  finish(tree: SegmentBases, span: AnchoredSpan): WrittenCode {
    const owning = () =>
      this.#registers.flatMap((entry, register) =>
        entry.borrowed || register === this.#result ? [] : [register],
      );
    if (this.#returns && this.#result !== undefined) {
      this.place(this.#epilogue);
      this.emit({
        kind: 'return',
        span,
        value: this.#result,
        releasing: this.#owningOf(owning()),
      });
    }
    if (this.#parks > 0) {
      this.place(this.#stopEpilogue);
      this.letGo(this.#result === undefined ? owning() : [...owning(), this.#result], span);
      this.emit({ kind: 'stopped', span });
    }
    const { left, renumbered } = this.#dropped.registersLeft(this.#registers);
    const { written, instructions } = placedCode(this.#dropped.kept(this.#code), renumbered);
    const spans = written.map(({ span: at }) => spanIn(tree, at));
    return {
      registers: left,
      keys: this.keys.of(this.#dropped.registersLeft([...this.#registers.keys()]).left),
      instructions,
      spans,
      items: this.#items.length === 0 ? undefined : this.#items,
    };
  }

  /** Emits `instruction`, its `target` the label `target`. */
  #emitJumping(instruction: Jumping, target: Label): void {
    this.emit({ ...instruction, target: target.id });
  }
}

/**
 * The nodes the analysis of one flow function relates (reach-state.ts), and what it
 * knows of each without running: its type, whether that may reach a disposable, which handles it
 * may hold.
 *
 * - **Values** are the function's own (flow-ir.ts `FlowValue`), one node each, as in
 *   Genaim–Zanardini: a variable holds one object at a time, so a loop's object of this pass is
 *   never confused with the last pass's.
 * - **Cells:** a `let` captured or taken by `&` (`inCell`) lives in a cell, a handle of its own beside
 *   the value.
 * - **Inputs** are what the function was called with (../../summaries/summary.ts), kept apart from
 *   the variables that start as them, which code may assign; a captured `let`'s cell is its own
 *   input. The globals it names, and what a watching handle may give (`watched`), are inputs from
 *   where it first names them on. A transient's cell is the global it is (§7.1), which every call
 *   of the function nested in another shares, as all code naming a global does.
 * - **Nodes it makes:** a watched value as a call gives it (`watchedValue`), and argument values a
 *   call computes itself (a default, or a substituted invocation's result or argument).
 * - **Paths** are the parts reads name from a variable, interned by root and part, so reading
 *   `self->slot` twice names one value until a write may change it (design.md §5.2).
 * - **Last uses:** a temporary used only in the block computing it ends after its last use there,
 *   so a statement's temporaries don't linger in the state; a read of a variable at a name that may
 *   reach a disposable ends where its construct releases it, as lowering lets go of it (§16).
 * - **A value of no recorded type** (a temporary the IR's builder leaves untyped, such as a
 *   pattern's step or a loop's cursor step) is any value: it may reach a disposable, and anything
 *   at all, so the operations making it relate it as they would any other.
 */

import { memo } from '../../../../../../foundation/structures/memo/index.ts';
import type { VariableEntity } from '../../../../../binder/entities/variables.ts';
import type { Relevance } from '../../../../contexts/context.ts';
import type { FlowFunction, Operation, ValueId } from '../../../../surface/flow/flow-ir.ts';
import { namedReadEndsOf } from '../../../../surface/flow/releases.ts';
import { lastUsesOf } from '../../../../surface/flow/uses.ts';
import type { MemberStep } from '../../../../surface/patterns/checked-steps.ts';
import type { Type } from '../../../../types/type/index.ts';
import { entryValuesOf } from '../../../flow/entry-values.ts';
import { type Input, sameInput } from '../../input.ts';
import { anyReach, type Grain, type HandleReach } from '../../type-facts/reach.ts';
import type { NodeId } from './node-numbering.ts';
import { type NodePart, type PathNode, readKindOf } from './paths.ts';

/**
 * What the analysis reads of types: which values it follows (`tracked`), relevance to the cycles it
 * reports, the handles a value may hold, a cell's type.
 */
export interface TypeFacts {
  readonly grain: Grain;
  readonly tracked: (type: Type) => boolean;
  readonly relevanceOf: (type: Type) => Relevance;
  readonly reachOf: (type: Type) => HandleReach;
  readonly knownReachOf: (type: Type) => HandleReach;
  /** Whether a value of `type` is no node itself, only its parts' (type-facts/reach.ts). */
  readonly isOnlyItsParts: (type: Type) => boolean;
  /** Whether a value of `type` may hold an unbounded node by value (type-facts/relations.ts). */
  readonly holdsUnbounded: (type: Type) => boolean;
  readonly cellOf: (type: Type) => Type;
  /** Whether two narrowed reads of one value are never one value (../../facts.ts). */
  readonly readsApart: (first: MemberStep, second: MemberStep) => boolean;
}

/**
 * One input: what it is, the node it is as given, the value that starts as it, and its type; none
 * for what a watching handle may give, which may be any value.
 */
export interface InputSlot {
  readonly input: Input;
  readonly node: NodeId;
  readonly value: ValueId;
  readonly type: Type | undefined;
}

export class Nodes {
  readonly flow: FlowFunction;
  /**
   * Whether findings may name parts of its inputs, not only its inputs (../callers/inputs.ts): not
   * in a recursive group, whose members name their inputs whole.
   */
  readonly inputParts: boolean;
  readonly #inputs: InputSlot[];
  readonly #facts: TypeFacts;
  readonly #size: number;
  /** How many inputs have nodes of their own, the cells' being theirs already. */
  readonly #owned: number;
  readonly #paths = new Map<string, NodeId>();
  /** How many nodes it made beyond its values, cells and inputs: paths and a call's own values. */
  #made = 0;
  readonly #madeTypes = new Map<NodeId, Type | undefined>();
  readonly #defaults = new Map<Operation, Map<number, NodeId>>();
  readonly #callNodes = new Map<ValueId, Map<string, NodeId>>();
  #watchedValue: NodeId | undefined;
  readonly #steps = new Map<object, number>();
  readonly #globals: InputSlot[] = [];
  readonly #pathNodes = new Map<NodeId, PathNode>();
  readonly #pathsByRoot = new Map<NodeId, NodeId[]>();
  readonly #tracked = new Map<NodeId, boolean>();
  /** Each node's reach by its type, which never changes: the analysis asks it of every pair. */
  readonly #reaches = new Map<NodeId, HandleReach>();
  #ends: ReadonlyMap<Operation, readonly ValueId[]> | undefined;
  readonly #assigned: ReadonlySet<ValueId>;

  constructor(flow: FlowFunction, facts: TypeFacts, inputParts: boolean) {
    this.flow = flow;
    this.inputParts = inputParts;
    this.#facts = facts;
    this.#size = flow.values.length;
    this.#inputs = [...inputSlots(flow, this.#size, facts.cellOf)];
    this.#owned = this.#inputs.filter((slot) => !this.isCellNode(slot.node)).length;
    this.#assigned = new Set(
      flow.blocks.flatMap(({ operations }) =>
        operations.flatMap((operation) => ('into' in operation ? [operation.into] : [])),
      ),
    );
  }

  /**
   * Whether `value` lives in a cell: a `let` a closure captures or a call takes by `&` (`inCell`),
   * as lowering puts it in one. What holds the cell is what the analysis finds holds it.
   */
  isCell(value: ValueId): boolean {
    const found = this.flow.values[value];
    return found?.kind === 'variable' && found.inCell;
  }

  /** What the function was called with, and the globals it reaches through what it calls. */
  get inputs(): readonly InputSlot[] {
    return this.#inputs;
  }

  /**
   * An input named while running: a global, a callback result, or what code nobody sees may give
   * back (a watched value, any global, what an input may give back), which may be any value.
   */
  namedInput(
    input: Extract<
      Input,
      { kind: 'global' | 'watched' | 'anyGlobal' | 'givenBack' | 'invocation' }
    >,
  ): InputSlot {
    const found = this.#inputs.find((slot) => sameInput(slot.input, input));
    if (found !== undefined) {
      return found;
    }
    const type = input.kind === 'global' || input.kind === 'invocation' ? input.type : undefined;
    const named: InputSlot = { input, node: -1 - this.#globals.length, value: -1, type };
    this.#globals.push(named);
    this.#inputs.push(named);
    return named;
  }

  /** The nodes of the globals the function names, each as given and as its value. */
  get globalNodes(): readonly NodeId[] {
    return this.#inputs
      .filter((slot) => slot.input.kind === 'global')
      .flatMap((slot) => [slot.node, slot.value]);
  }

  /** Whether `node` stands for what any watching handle may give. */
  isWatched(node: NodeId): boolean {
    return this.#inputs.some((slot) => slot.input.kind === 'watched' && slot.node === node);
  }

  /**
   * The node a call makes of what a watching handle may give, as it relates it where it uses it: one
   * value of the call, ended after its use there.
   */
  watchedValue(): NodeId {
    this.#watchedValue ??= this.#allocate(undefined);
    return this.#watchedValue;
  }

  /**
   * A value the call giving `into` computes itself as `role` says: a substituted invocation's
   * result or argument (../calls/callbacks/invocations.ts), of `type` where known, ended with the
   * call.
   */
  callNode(into: ValueId, role: string, type?: Type): NodeId {
    const own = memo(this.#callNodes, into, () => new Map<string, NodeId>());
    return memo(own, role, () => this.#allocate(type));
  }

  /** The values the call giving `into` computed itself (`callNode`). */
  callNodesOf(into: ValueId): readonly NodeId[] {
    return [...(this.#callNodes.get(into)?.values() ?? [])];
  }

  /** A default's value at the call that left its parameter out. */
  defaultOf(call: Operation, index: number, type: Type | undefined): NodeId {
    const defaults = memo(this.#defaults, call, () => new Map<number, NodeId>());
    return memo(defaults, index, () => this.#allocate(type));
  }

  defaults(): readonly NodeId[] {
    return [...this.#defaults.values()].flatMap((defaults) => [...defaults.values()]);
  }

  #allocate(type: Type | undefined): NodeId {
    const node = 2 * this.#size + this.#owned + this.#made;
    this.#made += 1;
    this.#madeTypes.set(node, type);
    return node;
  }

  cell(value: ValueId): NodeId {
    return this.#size + value;
  }

  /**
   * Whether `value` is a parameter, or a variable a closure captured by value, that nothing
   * assigns: it holds what the function was given. A captured `let`'s cell is no such: whoever
   * shares the cell may assign it.
   */
  isStable(value: ValueId): boolean {
    const given =
      this.flow.parameters.includes(value) ||
      this.#inputs.some((slot) => slot.input.kind === 'capture' && slot.value === value);
    return given && !this.#assigned.has(value);
  }

  /** The lexical variable using this particular cell node (a saved copy does not name a variable). */
  variableInCell(node: NodeId): ValueId | undefined {
    return node >= this.#size && node < 2 * this.#size ? node - this.#size : undefined;
  }

  /** Whether the node stands for a compiler-owned cell, including a saved capture or a related slot. */
  isCellNode(node: NodeId): boolean {
    return this.cellVariableOf(node) !== undefined;
  }

  /** The variable whose cell `node` stands for: the cell, a capture of it, or a related slot. */
  cellVariableOf(node: NodeId): ValueId | undefined {
    const part = this.pathOf(node)?.part;
    return part?.kind === 'capture' || part?.kind === 'related'
      ? this.cellVariableOf(part.source)
      : this.variableInCell(node);
  }

  /** The node of the part `part` of `root`'s value, read as `kind`, of type `type`. */
  path(root: NodeId, part: NodePart, type: Type | undefined): NodeId {
    const key = `${root}/${this.partKey(part)}`;
    const known = this.#paths.get(key);
    if (known !== undefined) {
      return known;
    }
    const node = this.#allocate(type);
    this.#paths.set(key, node);
    this.#pathNodes.set(node, { root, part, kind: readKindOf(part, this.#facts.grain), type });
    const siblings = this.#pathsByRoot.get(root) ?? [];
    this.#pathsByRoot.set(root, [...siblings, node]);
    return node;
  }

  /** The node of the part `part` of `root`'s value, where a read named it already. */
  knownPath(root: NodeId, part: NodePart): NodeId | undefined {
    return this.#paths.get(`${root}/${this.partKey(part)}`);
  }

  /**
   * What names a part, alike wherever it is read: a field by its name, which a member access, a
   * pattern and a generic's struct constraint name alike, a tuple's element by position, any other
   * part by its kind, and a step of its own kind (a union's member, an array pattern's) by itself.
   * A field a trait requires is no part a path names: its read is a call (../operations.ts).
   */
  partKey(part: NodePart): string {
    if (part.kind === 'related') {
      return `related:${part.source}`;
    }
    if (part.kind === 'capture') {
      return `capture:${part.closure}:${part.index}`;
    }
    if (part.kind !== 'step') {
      return part.kind;
    }
    const { step } = part;
    if (typeof step === 'number' || step.kind === 'variantField') {
      return `#${typeof step === 'number' ? step : step.index}`;
    }
    if (step.kind === 'field') {
      return `.${step.name}`;
    }
    let id = this.#steps.get(step);
    if (id === undefined) {
      id = this.#steps.size;
      this.#steps.set(step, id);
    }
    return `@${id}`;
  }

  /** The path `node` is, if it is one. */
  pathOf(node: NodeId): PathNode | undefined {
    return this.#pathNodes.get(node);
  }

  /** The path nodes whose root is `root`. */
  pathsFrom(root: NodeId): readonly NodeId[] {
    return this.#pathsByRoot.get(root) ?? [];
  }

  allPaths(): readonly NodeId[] {
    return [...this.#pathNodes.keys()];
  }

  typeOf(node: NodeId): Type | undefined {
    if (node < 0) {
      return this.#globals[-1 - node]?.type;
    }
    if (node < this.#size) {
      return this.flow.values[node]?.type;
    }
    if (node < 2 * this.#size) {
      const content = this.flow.values[node - this.#size]?.type;
      return content === undefined ? undefined : this.#facts.cellOf(content);
    }
    if (node < 2 * this.#size + this.#owned) {
      return this.#inputs[node - 2 * this.#size]?.type;
    }
    return this.#madeTypes.get(node);
  }

  /**
   * Whether `node`'s values may reach a disposable, as some instantiation may have them: what
   * decides whether a cycle through them is reported, and whether releasing them runs code.
   */
  reachesDisposable(node: NodeId): boolean {
    const type = this.typeOf(node);
    return type === undefined || this.#facts.relevanceOf(type) !== 'no';
  }

  /** Whether the analysis follows `node`'s values, as some instantiation may have them. */
  isTracked(node: NodeId): boolean {
    return memo(this.#tracked, node, () => {
      const type = this.typeOf(node);
      return type === undefined || this.#facts.tracked(type);
    });
  }

  relevanceOf(type: Type): Relevance {
    return this.#facts.relevanceOf(type);
  }

  reachOf(node: NodeId): HandleReach {
    return memo(this.#reaches, node, () => {
      const type = this.typeOf(node);
      return type === undefined ? anyReach : this.#facts.reachOf(type);
    });
  }

  /**
   * Whether `node` and `other` read members of one union value that share no value (§4.2): a value
   * is one member at a time, so where one was read the other is no value at all.
   */
  areExclusiveMembers(node: NodeId, other: NodeId): boolean {
    const [first, second] = [this.pathOf(node), this.pathOf(other)];
    if (first === undefined || second === undefined || first.root !== second.root) {
      return false;
    }
    const [one, another] = [memberStepOf(first.part), memberStepOf(second.part)];
    return one !== undefined && another !== undefined && this.#facts.readsApart(one, another);
  }

  /** Whether `node`'s value is no node itself, only its parts': a struct of handles is. */
  isOnlyItsParts(node: NodeId): boolean {
    const type = this.typeOf(node);
    return type !== undefined && this.#facts.isOnlyItsParts(type);
  }

  /** The temporaries ending after `operation` (the banner's last uses). */
  endingAfter(operation: Operation): readonly ValueId[] {
    this.#ends ??= this.#endsOf();
    return this.#ends.get(operation) ?? [];
  }

  /**
   * Where each temporary ends: after its last use, but a read of a variable at a name that may
   * reach a disposable at the release listing it, where lowering lets go of it (§16).
   */
  #endsOf(): ReadonlyMap<Operation, readonly ValueId[]> {
    const released: ReadonlyMap<ValueId, Operation> = namedReadEndsOf(this.flow, (each) =>
      this.reachesDisposable(each),
    );
    const ends = new Map<Operation, ValueId[]>();
    for (const [operation, values] of lastUsesOf(this.flow)) {
      ends.set(
        operation,
        values.filter((value) => !released.has(value)),
      );
    }
    for (const [read, release] of released) {
      memo(ends, release, () => []).push(read);
    }
    return ends;
  }
}

/**
 * The function's inputs, a captured `let`'s cell and a transient's typed as the cells they are
 * (`cellOf`), each at its variable's cell node.
 */
function inputSlots(
  flow: FlowFunction,
  size: number,
  cellOf: (type: Type) => Type,
): readonly InputSlot[] {
  const slots: Omit<InputSlot, 'node'>[] = [];
  const slot = (input: Input, value: ValueId) => {
    const type = flow.values[value]?.type;
    if (type !== undefined) {
      slots.push({ input, value, type });
    }
  };
  const entries = entryValuesOf(flow);
  for (const entry of entries) {
    if (entry.role === 'parameter' || entry.role === 'capture') {
      slot({ kind: entry.role, index: entry.index }, entry.value);
    } else if (entry.role === 'self') {
      slot({ kind: 'self' }, entry.value);
    }
  }
  const globals = new Set<unknown>();
  flow.values.forEach((value, index) => {
    if (value.kind === 'global' && !globals.has(value.entity)) {
      globals.add(value.entity);
      if (value.type !== undefined) {
        slot({ kind: 'global', entity: value.entity, type: value.type }, index);
      }
    }
  });
  const own = slots.map((each, index) => ({ ...each, node: 2 * size + index }));
  const cellSlot = (value: ValueId, input: (entity: VariableEntity, type: Type) => Input) => {
    const found = flow.values[value];
    if (found?.kind !== 'variable' || !found.inCell || found.type === undefined) {
      return [];
    }
    const type = cellOf(found.type);
    return [{ input: input(found.entity, type), value, type, node: size + value }];
  };
  const cells = entries.flatMap((entry) =>
    entry.role === 'capture'
      ? cellSlot(entry.value, () => ({ kind: 'cell', index: entry.index }))
      : [],
  );
  const transients = entries.flatMap((entry) =>
    entry.role === 'transient'
      ? cellSlot(entry.value, (entity, type) => ({ kind: 'global', entity, type }))
      : [],
  );
  return [...own, ...cells, ...transients];
}

/** The narrowing step `part` reads, if it reads one. */
function memberStepOf(part: NodePart): MemberStep | undefined {
  return part.kind === 'step' && typeof part.step !== 'number' && part.step.kind === 'member'
    ? part.step
    : undefined;
}

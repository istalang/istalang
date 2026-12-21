/**
 * One flow function under construction (../../../../surface/flow/flow-ir.ts): its values, its
 * blocks and the block code is added to now. The construct tables (../expressions/index.ts,
 * ../statements.ts, …) say what each construct adds, scopes.ts what is released where; this module
 * owns the graph's shape.
 *
 * - Code is added to the current block. Once it has ended (a `return`, an exit, a stop), code built
 *   after it goes in a fresh block nothing jumps to, so it is still built, as code no path reaches.
 * - A name the body declares is one variable per function; any other name a global.
 * - The view the body's facts are read through changes inside a field loop's pass (`inView`):
 *   each pass reads the body as that pass checked it (§11.2).
 */

import type { VariableEntity } from '../../../../../binder/entities/variables.ts';
import type { Expression } from '../../../../../syntax/expressions/index.ts';
import type { Block, Statement } from '../../../../../syntax/statements/index.ts';
import type { SyntaxNode } from '../../../../../syntax/tree/index.ts';
import type { Identifier, Invalid, NodeOf } from '../../../../../syntax/tree/node.ts';
import type { CheckedBody } from '../../../../surface/body/checked-body.ts';
import type { FitStep, ValueSite, WrittenFit } from '../../../../surface/body/checked-fit.ts';
import { entityInBody } from '../../../../surface/body/chosen-names.ts';
import type { DecidedNode } from '../../../../surface/body/decisions.ts';
import type { ConstantForm } from '../../../../surface/declared/constants/constant-form.ts';
import type {
  BlockId,
  BranchTest,
  Computation,
  Exit,
  FlowBlock,
  FlowFunction,
  FlowValue,
  Operation,
  ValueId,
} from '../../../../surface/flow/flow-ir.ts';
import { holdsNoValue } from '../../../../types/algebra/questions.ts';
import { isExact } from '../../../../types/fitting/fit/index.ts';
import type { Type } from '../../../../types/type/index.ts';
import type { Constructs, FlowInputs, OpenChain } from './flow-inputs.ts';
import { type Made, Scopes } from './scopes.ts';

interface OpenBlock {
  readonly operations: Operation[];
  exit: Exit | undefined;
}

export class FlowBuilder {
  readonly inputs: FlowInputs;
  readonly root: SyntaxNode;
  /** What the function returns: its body's result; undefined where checking found none. */
  readonly result: Type | undefined;
  readonly parameters: ValueId[] = [];
  readonly captures: ValueId[] = [];
  readonly scopes = new Scopes({
    emit: (operation) => this.emit(operation),
    end: (exit) => this.end(exit),
    made: () => this.#values.length,
    madeSince: (first) => this.#madeSince(first),
  });
  readonly #values: FlowValue[] = [];
  /** How many temporaries each site made so far, which tells apart those a role doesn't. */
  readonly #temporaries = new Map<NodeOf<string>, number>();
  readonly #blocks: OpenBlock[] = [];
  readonly #variables = new Map<VariableEntity, ValueId>();
  readonly #globals = new Map<VariableEntity, ValueId>();
  /** The temporaries that read a variable at a name: its value, which they compute nothing of. */
  readonly #reads = new Set<ValueId>();
  readonly #constructs: Constructs;
  #self: ValueId | undefined;
  #body: CheckedBody;
  #current: BlockId;
  /** The optional chain whose links are being built, if any. */
  chain: OpenChain | undefined;

  constructor(
    inputs: FlowInputs,
    root: SyntaxNode,
    constructs: Constructs,
    result: Type | undefined = inputs.body.result,
  ) {
    this.inputs = inputs;
    this.root = root;
    this.result = result;
    this.#constructs = constructs;
    this.#body = inputs.body;
    this.#current = this.newBlock();
  }

  /** `node`'s value, computed in the current block, as it fits where it is used. */
  expression(node: Expression): ValueId {
    return this.#constructs.expression(this, node);
  }

  /** `node`'s value as computed, before any conversion checking fitted it with. */
  unfitted(node: Expression): ValueId {
    return this.#constructs.unfitted(this, node);
  }

  statement(node: Statement | Invalid): void {
    this.#constructs.statement(this, node);
  }

  /** `node`'s statements in a scope of their own, and the value it gives (`Unit` with no tail). */
  block(node: Block): ValueId {
    return this.#constructs.block(this, node);
  }

  /** `node`, the function's own block, whose variables its return releases. */
  functionBlock(node: Block): ValueId {
    return this.#constructs.functionBlock(this, node);
  }

  /** The body's facts, as the pass being built reads them. */
  get body(): CheckedBody {
    return this.#body;
  }

  /** The value checking, or the instantiation read, decided `node` always has; else undefined. */
  decided(node: DecidedNode): boolean | undefined {
    return this.#body.decisionOf(node)?.value;
  }

  /** Runs `build` reading the body as `view`, a field loop's pass, reads it. */
  inView<Result>(view: CheckedBody, build: () => Result): Result {
    const outer = this.#body;
    this.#body = view;
    try {
      return build();
    } finally {
      this.#body = outer;
    }
  }

  /**
   * `value`, converted to the type expected at `site`, as checking fitted it there; as it is where
   * it doesn't fit, a mistake reported there.
   */
  fit(site: ValueSite, value: ValueId): ValueId {
    const fitted = this.#body.fitsAt(site);
    return fitted === 'misfit' ? value : this.converted(site, value, fitted);
  }

  /**
   * `value` converted into `type` at `site`, as checking fits a value of its type there, in the
   * view the body is read through; `value` itself where either type isn't known.
   */
  fittedTo(site: NodeOf<string>, value: ValueId, type: Type | undefined): ValueId {
    const from = this.valueOf(value).type;
    if (from === undefined || type === undefined) {
      return value;
    }
    const fit = this.inputs.checker.fitOf(from, type);
    return fit === undefined || isExact(fit)
      ? value
      : this.converted(site, value, [{ from, to: type, fit }]);
  }

  /**
   * `value` converted by each of `steps` at `site`, one copy each into a temporary of the type it
   * converts into, as lowering's `fittedValue` converts each; `value` itself for none. The last is of
   * `last` where given: an assignment's part, which static lifetimes relates as the part of the value
   * it was taken from (rules/lifetimes/).
   */
  converted(
    site: NodeOf<string>,
    value: ValueId,
    steps: readonly FitStep[],
    last?: Type | undefined,
  ): ValueId {
    return steps.reduce(
      (from, { to, fit }, index) =>
        this.copied(site, from, { to: index === steps.length - 1 ? (last ?? to) : to, fit }),
      value,
    );
  }

  /** `value` copied into a temporary of `to` at `site`, converted as `fit` says. */
  copied(
    site: NodeOf<string>,
    value: ValueId,
    { to, fit }: { readonly to: Type | undefined; readonly fit: WrittenFit },
  ): ValueId {
    const converted = this.temporary(site, to);
    this.emit({ op: 'copy', site, into: converted, from: value, fit });
    return converted;
  }

  /** The flow built: every block ended, the last one returning what reaches it. */
  finished(value: ValueId | undefined): FlowFunction {
    if (this.#open(this.#current).exit === undefined) {
      this.end({ kind: 'return', value, site: this.root });
    }
    return {
      root: this.root,
      parameters: this.parameters,
      captures: this.captures,
      self: this.#self,
      values: this.#values,
      blocks: this.#blocks.map(
        ({ operations, exit }): FlowBlock => ({ operations, exit: exit ?? { kind: 'stop' } }),
      ),
    };
  }

  // Values.

  /**
   * A temporary holding the value of `node`, of the type checking recorded for it; a link of an
   * optional chain's, of what its own step gives, which only the chain wraps (§10.4).
   */
  temporaryOf(node: Expression): ValueId {
    return this.temporary(node, this.#body.chainOf(node)?.carried ?? this.#body.typeOf(node));
  }

  /**
   * A temporary computed at `site`, of `type`, undefined where checking recorded none. `role` tells
   * it apart where `site` makes several (a loop's `step`); a further one with none is told apart by
   * its order among `site`'s, which the flow, built from the checked tree alone, fixes.
   */
  temporary(site: NodeOf<string>, type: Type | undefined, role?: string): ValueId {
    const made = this.#temporaries.get(site) ?? 0;
    this.#temporaries.set(site, made + 1);
    const told = role ?? (made === 0 ? undefined : String(made));
    return this.#value({
      kind: 'temporary',
      site,
      type,
      ...(told === undefined ? {} : { role: told }),
    });
  }

  /** `computation` of `operands`, computed at `site` into `into`, which it gives. */
  compute(
    into: ValueId,
    site: NodeOf<string>,
    computation: Computation,
    operands: readonly ValueId[] = [],
  ): ValueId {
    this.emit({ op: 'compute', site, into, computation, operands });
    return into;
  }

  /** The value `form`, of `type`, made at `site`: a literal, an offset, `Unit`. */
  constant(site: NodeOf<string>, type: Type | undefined, form: ConstantForm): ValueId {
    return this.compute(this.temporary(site, type), site, { kind: 'constant', form });
  }

  /** What `build` gives, and what it made (`Made`), as lowering allocates registers. */
  madeIn<Result>(build: () => Result): { readonly result: Result; readonly made: Made } {
    const first = this.#values.length;
    const result = build();
    return { result, made: this.#madeSince(first) };
  }

  /**
   * What `build` gives, and what it made that no scope releases yet, claimed for its construct to
   * release (`Scopes.claim`): a header's, released on each path out of it, once.
   */
  claimedIn<Result>(build: () => Result): { readonly result: Result; readonly made: Made } {
    const { result, made } = this.madeIn(build);
    return { result, made: this.scopes.claim(made) };
  }

  /** The temporaries computed since value `first`, the reads of variables at a name apart. */
  #madeSince(first: number): Made {
    const made = this.#values
      .slice(first)
      .flatMap((value, offset) => (value.kind === 'temporary' ? [first + offset] : []));
    return {
      temporaries: made.filter((value) => !this.#reads.has(value)),
      namedReads: made.filter((value) => this.#reads.has(value)),
    };
  }

  /** The variable a name of the body declares, one value wherever it is named. */
  variable(entity: VariableEntity): ValueId {
    const known = this.#variables.get(entity);
    if (known !== undefined) {
      return known;
    }
    const value = this.#value({
      kind: 'variable',
      entity,
      type: this.#body.declaredTypeOf(entity.name),
      inCell: this.#body.inCell(entity.name),
    });
    this.#variables.set(entity, value);
    return value;
  }

  /**
   * `from`'s value, read at `site` into a temporary of `type`: a copy out of a variable, the
   * variable's value as it stands, which no release ends; or a global's, computed there.
   */
  read(from: ValueId, site: NodeOf<string>, type: Type | undefined): ValueId {
    const into = this.temporary(site, type);
    this.emit({ op: 'copy', site, into, from, fit: undefined });
    if (this.valueOf(from).kind === 'variable') {
      this.#reads.add(into);
    }
    return into;
  }

  /**
   * `value`, given past the end of the scope it is computed in, its own: a variable's moved out of
   * it, so the scope's end can't end it.
   */
  owned(value: ValueId, site: NodeOf<string>): ValueId {
    if (!this.#reads.has(value)) {
      return value;
    }
    const moved = this.temporary(site, this.valueOf(value).type);
    this.emit({ op: 'copy', site, into: moved, from: value, fit: undefined });
    return moved;
  }

  /**
   * What `entity` names: a variable the body declares, or a global, of `type` if one: the type it
   * was declared with, which a read narrowing narrowed gives as its own (../expressions/index.ts).
   */
  named(entity: VariableEntity, type: Type | undefined): ValueId {
    if (this.#variables.has(entity) || this.#body.declaredTypeOf(entity.name) !== undefined) {
      return this.variable(entity);
    }
    const known = this.#globals.get(entity);
    if (known !== undefined) {
      return known;
    }
    const value = this.#value({ kind: 'global', entity, type });
    this.#globals.set(entity, value);
    return value;
  }

  /** A variable of an enclosing function this one captures, in the order captured. */
  captured(entity: VariableEntity, type: Type): ValueId {
    const value = this.#value({
      kind: 'variable',
      entity,
      type,
      inCell: this.#body.inCell(entity.name),
    });
    this.#variables.set(entity, value);
    this.captures.push(value);
    return value;
  }

  /** `name`, the function's own name inside it, as the closure it runs as (§6.4). */
  ownName(name: Identifier, type: Type | undefined): void {
    const entity = this.entityOf(name);
    if (entity !== undefined) {
      const value = this.#value({ kind: 'variable', entity, type, inCell: false });
      this.#variables.set(entity, value);
      this.#self = value;
    }
  }

  valueOf(id: ValueId): FlowValue {
    return this.#values[id] as FlowValue;
  }

  /** The variable `name` declares or names in the body; undefined for any other name. */
  entityOf(name: Identifier): VariableEntity | undefined {
    const entity = entityInBody(this.inputs, name);
    return entity?.kind === 'variable' ? entity : undefined;
  }

  #value(value: FlowValue): ValueId {
    this.#values.push(value);
    return this.#values.length - 1;
  }

  // Blocks.

  emit(operation: Operation): void {
    this.#open(this.#live()).operations.push(operation);
  }

  /** Every operation built so far, block by block. */
  operations(): readonly Operation[] {
    return this.#blocks.flatMap((block) => block.operations);
  }

  newBlock(): BlockId {
    this.#blocks.push({ operations: [], exit: undefined });
    return this.#blocks.length - 1;
  }

  /** Ends the current block with `exit`; what is built next goes in a block nothing jumps to. */
  end(exit: Exit): void {
    this.#open(this.#live()).exit = exit;
  }

  /** Goes on in `block`, jumping to it from the current one. */
  continueIn(block: BlockId): void {
    this.end({ kind: 'goto', to: block });
    this.#current = block;
  }

  /** Branches from the current block on `test` to `count` new ones, which it gives. */
  branch(test: BranchTest, count = 2): readonly BlockId[] {
    const to = Array.from({ length: count }, () => this.newBlock());
    this.end({ kind: 'branch', test, to });
    return to;
  }

  /**
   * Branches two ways on `test`, where it holds first; where `decided` fixes its value, goes to the
   * path taken alone, the other reached by none.
   */
  decidedBranch(test: BranchTest, decided: boolean | undefined): readonly [BlockId, BlockId] {
    if (decided === undefined) {
      return this.branch(test) as [BlockId, BlockId];
    }
    const to = [this.newBlock(), this.newBlock()] as const;
    this.end({ kind: 'goto', to: decided ? to[0] : to[1] });
    return to;
  }

  /**
   * Stops the route where `value`, in a body read for an instantiation, is of a type holding no
   * value, as a call giving `(Int, Int) & T` with `T = String`, or a parameter of one: it is never
   * there (§4.1), so nothing past it reads a part of it. What `stopsAt` records as checked, decided
   * for the instantiation; as checked, asking would read types checking is still settling.
   */
  stopPastNoValue(value: ValueId): void {
    const { type } = this.valueOf(value);
    const instance = this.#body.substitution.size > 0;
    if (instance && type !== undefined && holdsNoValue(type, this.inputs.checker.typeRules)) {
      this.end({ kind: 'stop' });
    }
  }

  /** Goes on in `block`, which something else jumps to. */
  resumeIn(block: BlockId): void {
    this.#current = block;
  }

  /** The current block, or a new one nothing jumps to where it has ended. */
  #live(): BlockId {
    if (this.#open(this.#current).exit !== undefined) {
      this.#current = this.newBlock();
    }
    return this.#current;
  }

  #open(block: BlockId): OpenBlock {
    return this.#blocks[block] as OpenBlock;
  }
}

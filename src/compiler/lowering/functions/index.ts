/**
 * Lowering one code entry (docs/arch/definition.md, "Frames"): a function instance's, or a nested
 * function's; the FunctionContext every handler works through, composed of per-concern units.
 *
 * - The body is read through what owns it (tables/instances/), a function instance or a top-level
 *   constant: its types are concrete, and its calls target the instances they close to. What it
 *   runs and releases is its flow's (../flow/writer.ts), built from that reading.
 * - The frame (frames.ts) is laid out as the Definition says, and its variables declared in that
 *   order (frame-variables.ts): the parameters, in order, a pack's elements each one (packs.ts),
 *   then a closure's captures, then locals and temporaries. A variable living in a cell is listed
 *   in `cells`; a reference parameter's register holds the caller's reference, and a captured
 *   cell's register the cell its closure carries.
 * - A parameter with a pattern (§6.1) takes its argument whole, in a register of its own, named
 *   only by its `as` name, which its flow takes apart.
 * - A lambda or local function (§6.4) answers to its own name through the closure it runs,
 *   taken once at its entry (`currentClosure`).
 * - An entry begins with its prologue, computing each parameter its call left out from its default
 *   (§5.2, §6.1, frame-variables.ts), read from the function's defaults (`inDefaults`); a struct's
 *   or variant's fields are parameters of a function of their own
 *   (syntax/declarations/field-defaults.ts), whose entry, with no body, builds the value from them
 *   (`lowerBuilt`, built-entries.ts), as an extern's computing its defaults calls the extern.
 * - Which body an entry reads, and its frame, are frames.ts's; an entry is lowered only through
 *   `instanceLowering` and `nestedLowering`, which put the two together.
 */

import { keyNumberOf } from '../../../definition/keys/key-numbers.ts';
import type { Register } from '../../../definition/operands.ts';
import type { FunctionId } from '../../../definition/table-ids.ts';
import type { CodeFunction } from '../../../definition/tables/functions.ts';
import type { Value } from '../../../definition/values/values.ts';
import { wellKnown } from '../../../foundation/language/well-known/index.ts';
import type { Persistence } from '../../../foundation/language/well-known/marks.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { CheckedBody } from '../../checker/surface/body/checked-body.ts';
import type { ResolvedCall } from '../../checker/surface/calls/resolved-call.ts';
import type { FunctionInstance } from '../../checker/surface/calls/witness-closing/index.ts';
import { substitutionOf } from '../../checker/surface/calls/witness-closing/index.ts';
import type { Fit } from '../../checker/types/fitting/fit/index.ts';
import { noSubstitution, type Substitution } from '../../checker/types/parts/substitution.ts';
import { kindType } from '../../checker/types/type/functions/code-marks.ts';
import type { Type } from '../../checker/types/type/index.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type { ContextConstantDeclaration } from '../../syntax/declarations/index.ts';
import type { Lambda } from '../../syntax/expressions/closures/lambdas.ts';
import type { Block } from '../../syntax/statements/index.ts';
import type { NodeOf } from '../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import { type ClosedCall, closeCallWithin } from '../calls/closed-calls.ts';
import type { FunctionContext, Lowering } from '../context.ts';
import type { LoweringChecker } from '../declared-types.ts';
import { loadBehind } from '../flow/places/parts.ts';
import { VariableRegisters } from '../flow/variables.ts';
import { awaitFuture } from '../flow/waits/prelude.ts';
import { writeFlow } from '../flow/writer.ts';
import { emitConstant } from '../tables/constants.ts';
import type { UnfoldedCode } from '../tables/folding/unfolded.ts';
import {
  type BodyOwner,
  type FieldPassStep,
  type NestedInstance,
  ownerInstance,
  ownerModule,
} from '../tables/instances/index.ts';
import type { DefinitionTables } from '../tables/tables.ts';
import { codeEntry } from './code/code-entry.ts';
import { CodeWriter } from './code/code-writer.ts';
import { type KeptMeaning, keepKey } from './code/keep-keys.ts';
import { fittedValue } from './fits/index.ts';
import {
  declareFrame,
  type EntryContext,
  type EntryParameter,
  type FrameSlot,
  frameSlots,
} from './frame-variables.ts';
import {
  accessorFrame,
  type BodyReading,
  builtFrame,
  defaultsReading,
  type Frame,
  instanceFrame,
  loweredInstance,
  loweredNested,
  nestedFrame,
  passedBody,
} from './frames.ts';

/** The lowering of `instance`'s entry; undefined for an instance with no body, an extern. */
export function instanceLowering(
  lowering: Lowering,
  instance: FunctionInstance,
): FunctionLowering | undefined {
  const lowered = loweredInstance(lowering, instance);
  return lowered === undefined
    ? undefined
    : FunctionLowering.of(lowered, instanceFrame(lowered, instance));
}

/**
 * The lowering of an entry built from `instance`'s parameters, which has no body of its own
 * (built-entries.ts); async when it awaits what it gives, `awaited`.
 */
export function builtLowering(
  lowering: Lowering,
  instance: FunctionInstance,
  awaited?: Type,
): FunctionLowering {
  const owner = { kind: 'function', instance } as const;
  return FunctionLowering.of(
    { ...lowering, owner, body: undefined },
    builtFrame(lowering, instance, awaited),
  );
}

/** The lowering of the accessor of the context constant `declaration`, from its initializer (§7.1). */
export function accessorLowering(
  lowering: Lowering,
  declaration: ContextConstantDeclaration,
): FunctionLowering {
  const owner = { kind: 'contextConstant', declaration } as const;
  const body =
    lowering.tables.declared.bodyOf(owner) ??
    unreachable('A context constant has a checked initializer.');
  return FunctionLowering.of(
    { ...lowering, owner, body },
    accessorFrame(lowering, declaration, body.result),
  );
}

/** The lowering of a nested function's entry, read through its owner's body (§6.4). */
export function nestedLowering(lowering: Lowering, nested: NestedInstance): FunctionLowering {
  const lowered = loweredNested(lowering, nested.owner);
  return FunctionLowering.of(lowered, nestedFrame(lowered, nested));
}

/** What every context lowering one entry shares, whatever it reads: the frame and the code. */
interface EntryState extends Lowering {
  readonly module: ModuleId;
  readonly frame: Frame;
  readonly code: CodeWriter;
  readonly variables: VariableRegisters;
}

class FunctionLowering implements EntryContext {
  readonly checker: LoweringChecker;
  readonly tables: DefinitionTables;
  readonly module: ModuleId;
  readonly frame: Frame;
  readonly code: CodeWriter;
  readonly variables: VariableRegisters;
  readonly #state: EntryState;
  #layout: readonly FrameSlot[] | undefined;
  /** The body as the entry, its prologue or a pass of its field loops reads it, and its owner. */
  readonly #reading: BodyReading;

  /** The lowering of the entry `lowered` owns, laid out as `frame`. */
  static of(lowered: Lowering & BodyReading, frame: Frame): FunctionLowering {
    const { checker, tables, owner, body } = lowered;
    const entry: EntryState = {
      checker,
      tables,
      module: ownerModule(checker, owner),
      frame,
      code: new CodeWriter(tables.types.reference(frame.result), tables.types),
      variables: new VariableRegisters((type) => checker.typeKeys.typeKey(type)),
    };
    return new FunctionLowering(entry, { owner, body });
  }

  private constructor(entry: EntryState, reading: BodyReading) {
    ({
      checker: this.checker,
      tables: this.tables,
      module: this.module,
      frame: this.frame,
      code: this.code,
      variables: this.variables,
    } = entry);
    this.#state = entry;
    this.#reading = reading;
  }

  substitution(): Substitution {
    const { body, owner } = this.#reading;
    if (body !== undefined) {
      return body.substitution;
    }
    return owner.kind === 'function' || owner.kind === 'defaults'
      ? substitutionOf(owner.instance)
      : noSubstitution;
  }

  waitingMode(): Persistence {
    const { mode } = this.frame;
    return mode === 'simple'
      ? unreachable(`Simple code waits in ${this.frame.header.name}.`)
      : mode;
  }

  get body(): CheckedBody {
    return this.#reading.body ?? unreachable(`${this.frame.header.name} has no body to read.`);
  }

  get owner(): BodyOwner {
    return this.#reading.owner;
  }

  inFieldPasses(passes: readonly FieldPassStep[]): FunctionLowering {
    if (passes.length === 0) {
      return this;
    }
    const { owner } = this.#reading;
    const within = { ...owner, passes: [...(owner.passes ?? []), ...passes] };
    return new FunctionLowering(this.#state, {
      owner: within,
      body: passedBody(this.body, passes),
    });
  }

  inDefaults(): FunctionLowering {
    const { owner } = this.#reading;
    if (owner.kind !== 'function') {
      unreachable('Only a function instance has defaults to compute.');
    }
    return new FunctionLowering(this.#state, defaultsReading(this.tables.declared, owner.instance));
  }

  /** The code entry for a function instance, whose body is `block`. */
  lower(block: Block): CodeFunction {
    const { listed, values, cells } = declareFrame(this, this.#slots());
    if (this.tables.rebindable) {
      this.#rebindable(block.span, this.#passedOn(values, cells, block.span));
    }
    this.#write(block, values);
    const defaults = this.inDefaults().#reading.body;
    return this.#entry(listed, defaults === undefined ? [this.body] : [this.body, defaults]);
  }

  /**
   * The parameters' values as the function bound to its slot takes them (§18): a captured `mut`
   * parameter's read from the cell it moved into, as it stands past the prologue.
   */
  #passedOn(
    values: readonly Register[],
    cells: ReadonlyMap<Register, Type>,
    span: AnchoredSpan,
  ): readonly Register[] {
    return values.map((variable) => {
      const inCell = cells.get(variable);
      return inCell === undefined ? variable : loadBehind(this, variable, inCell, span);
    });
  }

  /**
   * Hands a call to the function bound to the function's slot, past its prologue, so it takes
   * every parameter (§18): an async function's gives a future, awaited for the value.
   */
  #rebindable(span: AnchoredSpan, passed: readonly Register[]): void {
    const { mode, result } = this.frame;
    if (mode === 'simple') {
      const given = this.tables.types.reference(result);
      this.code.rebound(span, { passed, given }, (answer) => answer);
      return;
    }
    const future =
      this.checker.wellKnownType(wellKnown.future, [
        result,
        kindType(this.checker.typeRules, mode),
      ]) ?? unreachable('The prelude has futures.');
    const given = this.tables.types.reference(future);
    this.code.rebound(span, { passed, given }, (answer) =>
      awaitFuture(this, { future: answer, type: future, mode }, span),
    );
  }

  /**
   * The code entry for a function with no body of its own: its prologue, then what `build` makes
   * of its parameters, which it returns.
   */
  lowerBuilt(
    build: (context: FunctionContext, parameters: readonly Register[]) => Register,
    { rebindable }: { readonly rebindable: boolean } = { rebindable: false },
  ): CodeFunction {
    const { listed, values, cells } = declareFrame(this, this.#slots());
    const { span } = this.frame.function;
    if (rebindable && this.tables.rebindable) {
      this.#rebindable(span, this.#passedOn(values, cells, span));
    }
    const value = build(this, values);
    this.code.return(value, this.frame.function.span);
    return this.#entry(listed);
  }

  /**
   * The code entry each read of a context constant calls (§7.1): the instance's value once made;
   * while it isn't, the initializer's, made the instance's value then, its temporaries let go of
   * after that (flow/writer.ts). `name` keys it, as qualified.
   */
  lowerAccessor(declaration: ContextConstantDeclaration, name: string): CodeFunction {
    const { listed } = declareFrame(this, this.#slots());
    const { span } = declaration;
    const value = this.code.allocate(this.tables.types.reference(this.frame.result));
    const made = this.code.newLabel();
    this.code.contextConstant(value, name, made, span);
    const flow = this.tables.declared.flowOf(this.body, declaration.initializer);
    const end = { kind: 'contextConstant', into: value, name, span } as const;
    writeFlow(this, flow, { parameters: [], slots: [], end });
    this.code.place(made);
    this.code.return(value, span);
    return this.#entry(listed, [this.body]);
  }

  /** The code entry for a lambda or local function of the owner (§6.4). */
  lowerNested(node: Lambda | FunctionDeclaration): CodeFunction {
    const { listed, values } = declareFrame(this, this.#slots());
    this.#write(node, values);
    return this.#entry(listed, [this.body]);
  }

  /** Writes the flow of `root`, a function's block or a nested function, taking `parameters`. */
  #write(root: Block | Lambda | FunctionDeclaration, parameters: readonly Register[]): void {
    const flow =
      root.kind === 'Block'
        ? this.tables.declared.flowOf(this.body, root)
        : this.tables.declared.nestedFlowOf(this.body, root);
    writeFlow(this, flow, {
      parameters,
      slots: this.frame.parameters,
      end: { kind: 'return' },
    });
  }

  fitted(value: Register, type: Type, fit: Fit, site: NodeOf<string>): Register {
    return fittedValue(this, { register: value, type }, fit, site);
  }

  keyOf(meaning: KeptMeaning): string {
    const { frame, tables } = this;
    const scope = {
      tree: tables.treeAt(frame.header.module),
      root: frame.function,
      passes: this.#reading.owner.passes ?? [],
      written: this.checker.keys.written,
    };
    return keepKey(scope, meaning);
  }

  nestedIndex(node: Lambda | FunctionDeclaration): FunctionId {
    return this.tables.index({ kind: 'nested', nested: { owner: this.owner, node } });
  }

  closed(call: ResolvedCall): ClosedCall {
    return closeCallWithin(call, { body: this.body, owner: this.owner }, this.checker);
  }

  /** The frame's parameters, laid out once for declaring them and for the entry's header. */
  #slots(): readonly FrameSlot[] {
    this.#layout ??= frameSlots(this);
    return this.#layout;
  }

  /**
   * The finished entry, taking `parameters`, its code written from the bodies `written`, or built
   * by lowering with none.
   */
  #entry(parameters: readonly EntryParameter[], written?: readonly CheckedBody[]): UnfoldedCode {
    const { header, mode, captures } = this.frame;
    return codeEntry(
      this.code,
      {
        header,
        mode,
        parameters,
        captures: captures.map(({ entity }) => entity.name.text),
        span: this.frame.function.span,
        ...(written === undefined ? { built: true } : this.#fingerprint(written)),
      },
      this.tables,
    );
  }

  /** The fingerprint of the entry's code, checked in `bodies`; none but an ista entry's. */
  #fingerprint(bodies: readonly CheckedBody[]): { readonly fingerprint?: bigint } {
    const { module, owner } = this;
    if (this.frame.mode !== 'ista') {
      return {};
    }
    const parts = this.checker.keys.fingerprinted({
      module,
      node: this.frame.function,
      bodies,
      typeArguments: ownerInstance(owner)?.typeArguments ?? [],
    });
    return { fingerprint: keyNumberOf(JSON.stringify(parts)) };
  }

  constant(value: Value, type: Type, span: AnchoredSpan): Register {
    return emitConstant(this, value, type, span);
  }
}

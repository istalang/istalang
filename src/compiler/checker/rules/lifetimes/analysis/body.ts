/**
 * One flow function's analysis as it runs (index.ts drives it): the nodes, what it found, and the
 * updates every operation shares (operations.ts, calls/calls.ts).
 *
 * - **Writes** (design.md §2) are where a cycle closes: one whose value may reach its holder is a
 *   violation; otherwise each pair of inputs that would make it one is a requirement of the
 *   function's callers (design.md §5.3). Inputs are unrelated as the function starts, so only a
 *   value sharing with one input, written into a holder another input reaches, can close a cycle
 *   once called: an input reaching itself would be a cycle its caller already has.
 * - **Paths** stay one value until a write may change them: a write into a handle ends the paths
 *   through what may be it, assigning a variable ends the paths from it, and unseen code ends the
 *   paths from what it may reach.
 * - **Unseen code** (design.md §5.5) may make what it can reach reach each other as their types
 *   allow, the declaration graph's answer; what reaches those comes to reach that too.
 * - **Findings are made once,** on the last run over the fixed point, whose states hold every
 *   earlier one's (`recording`).
 */

import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { NodeOf } from '../../../../syntax/tree/node.ts';
import type { SignatureParameter } from '../../../check.ts';
import type { Relevance } from '../../../contexts/context.ts';
import type { WrittenFit } from '../../../surface/body/checked-fit.ts';
import type {
  FunctionCall,
  RequirementCall,
  ResolvedCall,
} from '../../../surface/calls/resolved-call.ts';
import type { FlowFunction, ValueId } from '../../../surface/flow/flow-ir.ts';
import { moreRelevant } from '../../../types/traits/derived/sendability.ts';
import type { Type } from '../../../types/type/index.ts';
import type { Violated, Violation } from '../findings/finding.ts';
import { exactInputKey, type Input, type WitnessInput } from '../input.ts';
import { cycleRelevance } from '../summaries/escaping.ts';
import type { CallSummary } from '../summaries/producer.ts';
import type { Summary } from '../summaries/summary.ts';
import type { GivenValue } from '../summaries/summary-items.ts';
import {
  type Conversion,
  conversionKey,
  cycleKey,
  type Invocation,
  type LentToCall,
  type Opening,
  type Requirement,
  requirementPlaceKey,
  type TypedCycle,
  type Write,
} from '../summaries/summary-items.ts';
import { liftedPairs } from './callers/inputs.ts';
import { cycleOf } from './cycles/cycles.ts';
import type { ReachPairs } from './cycles/reach-pairs.ts';
import type { GrainPolicy } from './grains/policy.ts';
import type { At } from './state/bindings.ts';
import type { FlowState } from './state/flow-state.ts';
import type { NodeId } from './state/node-numbering.ts';
import type { Nodes, TypeFacts } from './state/nodes.ts';
import { endPathsFrom, endPathsThrough } from './state/paths.ts';
import { changeValue } from './state/value-change.ts';
import { runUnseen, type UnseenCall } from './unseen/index.ts';

/** What an analysis reads beyond its body: types, and what the functions it calls do. */
export interface AnalysisContext {
  readonly facts: TypeFacts & {
    readonly keyOf: (type: Type) => string;
    /** The pairs of reaches the declaration graph allows, answered once for the program. */
    readonly pairs: ReachPairs;
  };
  /** What it does differently at its grain. */
  readonly policy: GrainPolicy;
  /** What `call`'s function does; undefined where that is code nobody can see. */
  readonly calleeSummary: (call: FunctionCall) => CallSummary | undefined;
  readonly parametersOf: (declaration: FunctionDeclaration) => readonly SignatureParameter[];
  /** `type`, written in `call`'s function, as `call` instantiates it. */
  readonly substitute: (type: Type, call: FunctionCall) => Type;
  /** Whether `iterate`'s cursor gives the items of what it is given and does nothing else. */
  readonly readsWhatItIterates: (iterate: FunctionDeclaration) => boolean;
  /**
   * The witnesses a call through a requirement runs where they are known (dispatch.ts); undefined
   * where this body can't see them, which it calls as code nobody sees.
   */
  readonly witnessesOf: (call: RequirementCall) => readonly FunctionCall[] | undefined;
  /**
   * The witness `call`'s instantiation gives for `witness`, a requirement on one of its function's
   * type parameters, as the call meets it; undefined where it gives none.
   */
  readonly witnessFor: (witness: WitnessInput, call: FunctionCall) => ResolvedCall | undefined;
  /** What a copy converting a value of `from` as `fit` says puts into an `any` (dispatch.ts). */
  readonly conversionsOf: (copied: {
    readonly from: Type;
    readonly into: Type;
    readonly fit: WrittenFit;
  }) => readonly Conversion[];
  /** The witnesses a conversion puts into its `any`; undefined where only an instantiation names them. */
  readonly witnessesPutIn: (conversion: Conversion) => readonly FunctionCall[] | undefined;

  /** What the default of `declaration`'s parameter at `index` relates to, of those before it. */
  readonly defaultResult: (declaration: FunctionDeclaration, index: number) => GivenValue;
  /** The program's transients (§7.1), each the global its cell is. */
  readonly transients: () => readonly Input[];
  /** Whether a call giving a value of `type` gives a future (surface/flow/flow-graph.ts). */
  readonly givesFuture: (type: Type | undefined) => boolean;
}

/** What analysing a nested function gives the body making its closure. */
interface NestedResult {
  readonly summary: Summary;
  readonly isAsync: boolean;
  /** Its inputs' types, by `inputKey`. */
  readonly inputTypes: ReadonlyMap<string, Type>;
}

/** Where a write lands: in the cell of `node`'s handle, or, not `exact`, of one it reaches. */
interface Written {
  readonly node: NodeId;
  readonly exact: boolean;
}

/** A write's holder, and its type. */
export interface Holder extends Written {
  readonly type: Type;
}

export class BodyAnalysis {
  readonly nodes: Nodes;
  readonly context: AnalysisContext;
  readonly references: ReadonlySet<ValueId>;
  /** The parameters written `esc` (index.ts `AnalyzeOptions`). */
  readonly kept: ReadonlySet<ValueId>;
  readonly violations = new Map<NodeOf<string>, Map<string, Violation>>();
  readonly requirements = new Map<string, Requirement>();
  /**
   * The separations its unknown calls rely on (unseen/index.ts), `share` requirements its callers
   * are required to see to only where its findings rely on them (unseen/separation.ts).
   */
  readonly separations = new Map<string, Requirement>();
  readonly always = new Map<string, TypedCycle>();
  readonly leaks = new Map<string, Input>();
  readonly calls = new Map<string, Input>();
  readonly reassigns = new Map<string, Input>();
  /** The unbounded nodes it may make writable, at the `nodes` grain (callers/inputs.ts). */
  readonly opens = new Map<string, Opening>();
  /** The handles whose state it may write, at the `nodes` grain (callers/inputs.ts). */
  readonly writes = new Map<string, Write>();
  /**
   * Its calls of its function parameters, by parameter, at the `nodes` grain (callers/inputs.ts).
   */
  readonly invocations = new Map<string, Invocation>();
  /** Its `&` parameters passed on to async calls, at the `nodes` grain (calls/lends.ts). */
  readonly lendsToAsync = new Map<string, Input>();
  /** Its `&` parameters' places lent to calls of its function inputs, at the `nodes` grain. */
  readonly lendsToCalls = new Map<string, LentToCall>();
  /** What it puts into an `any` whose witnesses only its instantiation names. */
  readonly conversions = new Map<string, Conversion>();
  /** Analyses a nested function, its closure made at `site`, its findings joining this one's. */
  readonly analyzeNested: (
    flow: FlowFunction,
    site: NodeOf<string>,
    signature: Type | undefined,
  ) => NestedResult;
  /**
   * Whether an unknown call it makes relies on the inputs it isn't given sharing nothing with those
   * it is (unseen/index.ts); where not, such a call reaches everything escaped.
   */
  readonly separates: boolean;
  /** The inputs code it runs unseen may reach. */
  readonly access = new Map<string, Input>();
  #recording = false;
  unseen = false;
  invocationOrdered = false;
  observesHeap = false;

  constructor(
    nodes: Nodes,
    context: AnalysisContext,
    {
      references,
      kept,
    }: { readonly references: ReadonlySet<ValueId>; readonly kept: ReadonlySet<ValueId> },
    nesting: {
      readonly analyze: BodyAnalysis['analyzeNested'];
      readonly separates: boolean;
    },
  ) {
    this.nodes = nodes;
    this.context = context;
    this.references = references;
    this.kept = kept;
    this.analyzeNested = nesting.analyze;
    this.separates = nesting.separates;
  }

  /** Whether findings are made: on the last run, over the fixed point (index.ts). */
  get recording(): boolean {
    return this.#recording;
  }

  record(): void {
    this.#recording = true;
  }

  /** The variable or path a value names, if it names one: a read through it reads that path. */
  canonOf(state: FlowState, value: ValueId): NodeId | undefined {
    const known = state.canon.get(value);
    if (known !== undefined) {
      return state.reach.isLive(known) ? known : undefined;
    }
    const found = this.nodes.flow.values[value];
    return found?.kind === 'temporary' ? undefined : value;
  }

  /** `value` ends, and the paths from it. */
  release(state: FlowState, value: ValueId): void {
    endPathsFrom(this.nodes, state, value);
    if (this.nodes.isCell(value)) {
      endPathsFrom(this.nodes, state, this.nodes.cell(value));
    }
    state.reach.kill(value);
    state.callees.delete(value);
    state.gives.delete(value);
  }

  /**
   * `value` written into `holder`'s cell: a violation where it may reach the holder already, else
   * a requirement on the inputs that would make it one; then what reaches the holder reaches it.
   */
  write(state: FlowState, holder: Holder, value: NodeId, site: NodeOf<string>): void {
    if (this.context.policy.findsCycles) {
      this.#checkWrite(state, holder, value, site);
    }
    this.link(state, holder, value, { inside: false });
  }

  /** Whether writing `value` into `holder`'s cell closes a cycle, or requires its callers it not. */
  #checkWrite(state: FlowState, holder: Holder, value: NodeId, site: NodeOf<string>): void {
    const closes = holder.exact
      ? state.reach.closes(holder.node, value)
      : state.reach.shares(holder.node, value);
    const onCycle = state.reach.reaches(holder.node, holder.node);
    if (
      (closes || onCycle) &&
      this.#reachesDisposable(state, closes ? value : holder.node, value)
    ) {
      // The cycle's types are found only where findings are made: the fixed point needs none.
      if (this.recording) {
        const cycle = closes
          ? cycleOf(this, state, holder, value)
          : cycleOf(this, state, { ...holder, exact: true }, holder.node);
        this.violate({ kind: 'write' }, site, cycle, undefined);
      }
    } else if (!closes) {
      this.lift(state, holder.node, value, {
        holderType: holder.type,
        kind: 'reach',
        origin: 'write',
        lands: 'behind',
      });
    }
  }

  /**
   * Whether what `from` and `value` hold may reach a disposable, as the values they reach say: a
   * closure this body made and a captured `let`'s cell say only what they hold, so a cycle of
   * closures and cells holding nothing else, `let f = fn: f()`, holds none (design.md §1).
   */
  #reachesDisposable(state: FlowState, from: NodeId, value: NodeId): boolean {
    const held = [from, value].flatMap((node) => [
      node,
      ...state.reach.reachedFrom(node),
      ...state.reach.aliasesOf(node),
    ]);
    return held.some(
      (node) =>
        this.nodes.reachesDisposable(node) &&
        !this.nodes.isCellNode(node) &&
        state.callees.get(node)?.kind !== 'closure',
    );
  }

  /**
   * What reaches `holder` comes to reach `value` (or only what it reaches, `inside`), written into
   * its cell, or, not `exact`, into one it reaches.
   */
  link(
    state: FlowState,
    holder: Written,
    value: NodeId,
    { inside, apart }: { readonly inside: boolean; readonly apart?: ReadonlySet<NodeId> },
  ): void {
    state.reach.link(holder.node, value, { exact: holder.exact, inside, apart });
    endPathsThrough(this.nodes, state, holder);
  }

  /**
   * The requirements on this function's callers that `value` not come to reach `holder` would
   * put: one on each pair of inputs, the one sharing with `value`, the other reaching or holding
   * `holder`.
   */
  lift(
    state: FlowState,
    holder: NodeId,
    value: NodeId,
    {
      holderType,
      valueType = this.nodes.typeOf(value),
      kind,
      origin,
      lands,
    }: Pick<Requirement, 'kind' | 'origin' | 'lands' | 'holderType'> & {
      readonly valueType?: Type | undefined;
    },
  ): void {
    if (!(this.recording && this.context.policy.findsCycles)) {
      return;
    }
    for (const pair of liftedPairs(this, state, { holder, value, kind, lands })) {
      this.require({ ...pair, origin, holderType, valueType });
    }
  }

  /**
   * The input a call of `callee` calls, where it is a function value this function was given and
   * calls as it was, which its caller may know (design.md §5.4); noted as called.
   */
  calledInput(state: FlowState, callee: NodeId): Input | undefined {
    const input = this.functionInputOf(state, callee);
    if (input !== undefined && this.recording) {
      this.calls.set(exactInputKey(input), input);
    }
    return input;
  }

  /** The function input `callee` is, as given: a function parameter, a capture or its own closure. */
  functionInputOf(state: FlowState, callee: NodeId): Input | undefined {
    const known = state.callees.get(callee);
    if (known?.kind === 'parameter') {
      return { kind: 'parameter', index: known.index };
    }
    const named = this.canonOf(state, callee);
    return this.nodes.inputs.find(
      (slot) =>
        slot.value === named && (slot.input.kind === 'capture' || slot.input.kind === 'self'),
    )?.input;
  }

  /** The node an input is known by: as given, or a reference parameter's own, its caller's place. */
  inputNodeOf(slot: Nodes['inputs'][number]): NodeId {
    return this.references.has(slot.value) ? slot.value : slot.node;
  }

  /** Notes `requirement` of this function's callers. */
  require(requirement: Requirement): void {
    this.#note(this.requirements, requirement);
  }

  /** Notes `requirement`, a separation an unknown call relies on (unseen/index.ts). */
  requireSeparation(requirement: Requirement): void {
    this.#note(this.separations, requirement);
  }

  /**
   * Notes `requirement` in `into`; two alike but for the type of what is written require it of any
   * value. Those types are told apart by identity, not spelling: one type spelled through an alias
   * is no second type.
   */
  #note(into: Map<string, Requirement>, requirement: Requirement): void {
    if (!this.context.policy.findsCycles) {
      return;
    }
    const { keyOf } = this.context.facts;
    const key = requirementPlaceKey(requirement);
    const known = into.get(key);
    if (known === undefined) {
      into.set(key, requirement);
    } else if (
      known.valueType !== undefined &&
      (requirement.valueType === undefined ||
        keyOf(requirement.valueType) !== keyOf(known.valueType))
    ) {
      into.set(key, { ...known, valueType: undefined });
    }
  }

  /**
   * Notes `cycle` closing at `site`: reported where a disposable is surely on it, else the
   * function's always, where its instantiation may close it.
   */
  violate(
    violated: Violated,
    site: NodeOf<string>,
    cycle: TypedCycle,
    callee: FunctionDeclaration | undefined,
  ): void {
    if (!(this.recording && this.context.policy.findsCycles)) {
      return;
    }
    const { keyOf } = this.context.facts;
    const relevance = cycleRelevance(this.context.facts, cycle);
    if (relevance === 'yes') {
      const holderType = cycle.deciding;
      const at = this.violations.get(site) ?? new Map<string, Violation>();
      this.violations.set(site, at);
      const key = `${violated.kind}:${keyOf(holderType)}`;
      if (!at.has(key)) {
        at.set(key, { ...violated, site, holderType, callee });
      }
    } else if (relevance === 'depends') {
      const key = cycleKey(cycle);
      if (!this.always.has(key)) {
        this.always.set(key, cycle);
      }
    }
  }

  /** Leaves `conversion`'s witnesses to each call instantiating this function to name and check. */
  liftConversion(conversion: Conversion): void {
    if (this.recording && this.context.policy.findsCycles) {
      this.conversions.set(conversionKey(conversion), conversion);
    }
  }

  /** `node` and what it holds are handed to code nobody sees, and so are the inputs it shares. */
  leak(state: FlowState, node: NodeId): void {
    if (!state.reach.isLive(node)) {
      return;
    }
    if (this.recording) {
      for (const slot of this.nodes.inputs) {
        if (state.reach.shares(node, this.inputNodeOf(slot))) {
          this.leaks.set(exactInputKey(slot.input), slot.input);
        }
      }
    }
    state.reach.escape(node);
  }

  /** Runs code nobody sees (unseen/index.ts): other executions, or the code `call` runs. */
  runUnseen(state: FlowState, call?: UnseenCall): void {
    runUnseen(this, state, call);
  }

  /** The relevance of `type`, the more of it and `other`'s. */
  relevance(type: Type, other?: Type): Relevance {
    const own = this.nodes.relevanceOf(type);
    return other === undefined ? own : moreRelevant(own, this.nodes.relevanceOf(other));
  }
}

/**
 * After `value` is written into a place `holder`'s own cell holds, the variable `place` naming that
 * place's value holds it too: a captured `let` is its cell's value and a variable at once.
 */
export function placeHolds(at: At, holder: Written, place: NodeId, value: NodeId): void {
  if (place !== holder.node && holder.exact) {
    changeValue(at, place, { kind: 'mutation', from: value });
  }
}

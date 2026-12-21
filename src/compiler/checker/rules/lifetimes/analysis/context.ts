/**
 * The contract an analysis of a body reads beyond the body (body.ts): its grain's policy, the type
 * facts and reach pairs answered once for the program, and what the functions it calls do. The
 * lifetimes rule builds one per grain (grain-run.ts) and passes it to every body it analyses.
 */

import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { SignatureParameter } from '../../../check.ts';
import type { WrittenFit } from '../../../surface/body/checked-fit.ts';
import type {
  FunctionCall,
  RequirementCall,
  ResolvedCall,
} from '../../../surface/calls/resolved-call.ts';
import type { FlowFunction, Operation } from '../../../surface/flow/flow-ir.ts';
import type { Conversion } from '../../../types/fitting/any-conversions.ts';
import type { Type } from '../../../types/type/index.ts';
import type { Input, WitnessInput } from '../input.ts';
import type { Summary } from '../summaries/summary.ts';
import type { GivenValue } from '../summaries/summary-items.ts';
import type { ReachPairs } from './cycles/reach-pairs.ts';
import type { GrainPolicy } from './grains/policy.ts';
import type { TypeFacts } from './state/nodes.ts';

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
  readonly calleeSummary: (call: FunctionCall) => Summary | undefined;
  readonly parametersOf: (declaration: FunctionDeclaration) => readonly SignatureParameter[];
  /** `type`, written in `call`'s function, as `call` instantiates it. */
  readonly substitute: (type: Type, call: FunctionCall) => Type;
  /** Whether `iterate`'s cursor gives the items of what it is given and does nothing else. */
  readonly readsWhatItIterates: (iterate: FunctionDeclaration) => boolean;
  /** Whether `callee` is the language's `clone` (proposal 25B, rule 2). */
  readonly isClone: (callee: FunctionDeclaration) => boolean;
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
  /** The witnesses `operation` of `flow` puts into an `any` (dispatch.ts). */
  readonly witnessesConvertedBy: (
    flow: FlowFunction,
    operation: Operation,
  ) => readonly FunctionCall[];
  /** The witnesses a conversion puts into its `any`; undefined where only an instantiation names them. */
  readonly witnessesPutIn: (conversion: Conversion) => readonly FunctionCall[] | undefined;

  /** What the default of `declaration`'s parameter at `index` relates to, of those before it. */
  readonly defaultResult: (declaration: FunctionDeclaration, index: number) => GivenValue;
  /**
   * The transients (§7.1) a future holds, its call made by `running`'s code to `callees`; every
   * one where either is unknown (type-facts/transients.ts).
   */
  readonly transientsHeldByFuture: (
    running: FunctionDeclaration | undefined,
    callees: readonly FunctionDeclaration[] | undefined,
  ) => readonly Input[];
  /** Whether a call giving a value of `type` gives a future (surface/flow/flow-graph.ts). */
  readonly givesFuture: (type: Type | undefined) => boolean;
}

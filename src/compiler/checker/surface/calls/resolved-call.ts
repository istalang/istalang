/**
 * What a call resolved to, as the checker hands it to lowering: the calls a body writes, and the
 * ones the language makes for a construct with no call written. A model `check.ts` names, kept
 * apart from the body model because the call model grows with every calling convention.
 */

import type { NameOrigin } from '../../../binder/bindings.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { Substitution } from '../../types/parts/substitution.ts';
import type { Type } from '../../types/type/index.ts';
import type { Binding } from './call-bindings.ts';
import type { RequirementOrigin } from './call-requirements.ts';

/**
 * What a call resolved to (§8.1, §6.2, §8.2). Generics are compiled per instantiation, so a call
 * carries everything its instantiation is made of; types in it may name the calling function's own
 * type parameters, which each of the caller's instantiations substitutes.
 *
 * - `function`: a declared function, with its type arguments, the function each requirement of
 *   its type parameters' constraints calls (`witnesses`), and where each of its parameters takes
 *   its value from at the call (`binding`, §6.1).
 * - `requirement`: a function a constraint requires, on one of the calling function's own type
 *   parameters, such as `op_add` under `T: Addable`, on an `any` type, or on a union through a trait
 *   it meets (§6). Which function it is depends, for a type parameter, on the caller's
 *   instantiation: the `witnesses` of the call that made it; for an `any` type, on the type of the
 *   value it is called with (§8.3); for a union, on how the union meets the trait: a function
 *   declared for it, or else the function of whichever member the value is.
 */
export type ResolvedCall = FunctionCall | RequirementCall;

/** Candidates preserve the implicit receiver even when the call has too few arguments to resolve. */
export interface CallCandidate {
  /** The executable declaration, or the required function for a trait call. */
  readonly function: FunctionDeclaration;
  /** The alias supplying the labels at this site, when written through one. */
  readonly alias?: FunctionDeclaration;
  readonly receiver?: Expression | undefined;
}

/** Incomplete calls and resolved calls share the same executable target and source spelling. */
export function callCandidate(
  written: FunctionDeclaration,
  target: FunctionDeclaration,
  receiver?: Expression,
): CallCandidate {
  return written === target
    ? { function: target, receiver }
    : { function: target, alias: written, receiver };
}

/** The declaration that supplies the argument labels at a written use. */
export function writtenFunctionOf(call: CallCandidate): FunctionDeclaration {
  return call.alias ?? call.function;
}

/**
 * The function `call` runs where `name`, its written callee, spells it through one of an alias's
 * spellings, its own or an import's (§5.5); undefined where `name` spells the function itself.
 */
export function aliasTargetOf(
  call: ResolvedCall,
  name: Identifier,
): FunctionDeclaration | undefined {
  const { alias } = call;
  const spelled =
    call.kind === 'function' &&
    alias !== undefined &&
    call.origins.some(
      (origin) => (origin === 'declaration' ? alias.name : origin.name).text === name.text,
    );
  return spelled ? call.function : undefined;
}

/** What every resolved call may carry about how it was written. */
interface WrittenAs extends CallCandidate {
  readonly origins: readonly NameOrigin[];
  /**
   * Which argument each parameter takes; a requirement's, its required function's parameters
   * (§8.2), which a witness's binding then maps onto its own.
   */
  readonly binding: Binding;
}

export interface FunctionCall extends WrittenAs {
  readonly kind: 'function';
  readonly typeArguments: readonly Type[];
  readonly witnesses: Witnesses;
}

export interface RequirementCall extends WrittenAs {
  readonly kind: 'requirement';
  readonly requirement: RequirementOrigin;
  /**
   * What the trait's `Self` and type parameters stand for where it is called (§8.2), which its
   * signature and mark are read through: `Self.Mode fn` is of `W.Mode` called on a `W`.
   */
  readonly substitution: Substitution;
  /** The requirement's own type arguments, when the required function is generic. */
  readonly typeArguments: readonly Type[];
  /** The witnesses of the constraints on those type arguments, as the call meets them. */
  readonly witnesses: Witnesses;
}

/**
 * How a type meets one requirement of a constraint's trait (§8.2), at the requirement's position
 * among the trait's (`traitRecordOf`): the call meeting a required function, or a getter
 * requirement's; or, for a getter requirement, `field`: the value is read as its type reads the
 * field it has, which code reading it decides for each type the value is.
 */
export type Witness =
  | { readonly kind: 'call'; readonly call: ResolvedCall }
  | { readonly kind: 'field'; readonly field: string };

/**
 * Per type parameter of a generic callee: for each of its constraints, in order, the witness of
 * each requirement of the constraint's trait that one meets, functions then getters, in the
 * trait's order; the callee calls them for its caller. A type parameter taken as meeting its bounds
 * has its functions' alone (conformance.ts `throughRequirements`): no instantiation reads it.
 */
export type Witnesses = ReadonlyMap<TypeBinder, readonly (readonly Witness[])[]>;

/** The calls among `witnesses`, in their order: what meeting a constraint makes code call. */
export function witnessCalls(witnesses: readonly Witness[]): readonly ResolvedCall[] {
  return witnesses.flatMap((witness) => (witness.kind === 'call' ? [witness.call] : []));
}

/** Every call `witnesses` holds, for each constraint of each type parameter. */
export function allWitnessCalls(witnesses: Witnesses): readonly ResolvedCall[] {
  return [...witnesses.values()].flat().flatMap(witnessCalls);
}

/** `witnesses` with each call `map` makes of it in its place; a field stays as it is. */
export function mapWitnessCalls(
  witnesses: Witnesses,
  map: (call: ResolvedCall) => ResolvedCall,
): Witnesses {
  return new Map(
    [...witnesses].map(([parameter, constraints]) => [
      parameter,
      constraints.map((met) => mapMetCalls(met, map)),
    ]),
  );
}

/** One constraint's `met` witnesses with each call `map` makes of it in its place. */
export function mapMetCalls(
  met: readonly Witness[],
  map: (call: ResolvedCall) => ResolvedCall,
): readonly Witness[] {
  return met.map(
    (witness): Witness =>
      witness.kind === 'call' ? { kind: 'call', call: map(witness.call) } : witness,
  );
}

/** Whether two witnesses are one: the same call, or a field of one name. */
export function sameWitness(left: Witness, right: Witness): boolean {
  return left.kind === 'call'
    ? right.kind === 'call' && left.call === right.call
    : right.kind === 'field' && left.field === right.field;
}

/**
 * The call meeting the requirement at `member` among `witnesses`, a constraint's; undefined where
 * none was found or a field meets it. A required function's is always a call.
 */
export function witnessCallAt(
  witnesses: readonly Witness[] | undefined,
  member: number,
): ResolvedCall | undefined {
  const witness = witnesses?.[member];
  return witness?.kind === 'call' ? witness.call : undefined;
}

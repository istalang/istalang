/**
 * What a call resolved to, as the checker hands it to lowering: the calls a body writes, and the
 * ones the language makes for a construct with no call written. A model `check.ts` names, kept
 * apart from the body model because the call model grows with every calling convention.
 */

import { memo } from '../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { NameOrigin } from '../../binder/bindings.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type { TypeParameter } from '../../syntax/declarations/type-parameters.ts';
import type { MemberAccess } from '../../syntax/expressions/access/index.ts';
import type { Call, TypeApplication } from '../../syntax/expressions/calls/index.ts';
import type { Expression } from '../../syntax/expressions/index.ts';
import type { Identifier, NodeOf } from '../../syntax/tree/node.ts';
import type { Substitution } from '../types/parts/substitution.ts';
import type { AnyType, Constraint, Type } from '../types/type/index.ts';

/**
 * What a call resolved to (§8.1, §6.2, §8.2). Generics are compiled per instantiation, so a call
 * carries everything its instantiation is made of; types in it may name the calling function's own
 * type parameters, which each of the caller's instantiations substitutes.
 *
 * - `function`: a declared function, with its type arguments, the function each requirement of
 *   its type parameters' constraints calls (`witnesses`), and where each of its parameters takes
 *   its value from at the call (`binding`, §6.1).
 * - `requirement`: a function a constraint requires, on one of the calling function's own type
 *   parameters, such as `op_add` under `T is Addable`, on an `any` type, or on a union through a trait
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

/**
 * Where each parameter of a called function takes its value from, in parameter order (§6.1): an
 * argument the call passes, numbered as passed (a method's receiver first, then the others as
 * written); for a rest parameter, the items it collects, into an array or a pack's tuple; or its
 * default, which the call leaves out and the function computes from the parameters before it as
 * the call starts.
 */
export type Binding = readonly ParameterSource[];

/**
 * The parameters the arguments of a call still being written fill so far: each as a `Binding`'s, a
 * parameter no argument gives yet unfilled.
 */
export type PartialBinding = readonly (ParameterSource | undefined)[];

type ParameterSource =
  | { readonly kind: 'argument'; readonly index: number }
  | { readonly kind: 'rest'; readonly items: readonly RestItem[] }
  | { readonly kind: 'default' };

/**
 * What a rest parameter collects: an argument, or an array collected of items in turn, which only
 * composing a call through a requirement makes: a witness's pack taking the required function's
 * rest parameter whole (witness-closing.ts).
 */
export type RestItem = PassedItem | CollectedItem;

/** An argument a rest parameter collects: its number, and whether it spreads its items (§6.1). */
export interface PassedItem {
  readonly kind: 'passed';
  readonly index: number;
  readonly isSpread: boolean;
}

/** An array of the items it lists, one item of the rest parameter collecting it. */
interface CollectedItem {
  readonly kind: 'collected';
  readonly items: readonly RestItem[];
}

/**
 * A call of a function value as checked (§6.4): which of the value's parameters each argument
 * fills, its pack one rest parameter (§8.1), once its arguments are judged to fill them; none
 * where they don't, which was reported.
 */
export interface ValueCallMade {
  readonly binding: Binding | undefined;
}

/**
 * The arguments `binding` passes, in parameter order, each as a rest parameter's item is: a
 * parameter's own argument spreads nothing; a default passes none. A written call's binding, which
 * collects no array of its own (`passedOf`).
 */
export function argumentsInOrder(binding: Binding): readonly PassedItem[] {
  return binding.flatMap((source) => {
    switch (source.kind) {
      case 'argument':
        return [{ kind: 'passed', index: source.index, isSpread: false }];
      case 'rest':
        return source.items.map(passedOf);
      default:
        return [];
    }
  });
}

/** `item`, an item of a written call's rest parameter: an argument, never an array composed in. */
export function passedOf(item: RestItem): PassedItem {
  return item.kind === 'passed'
    ? item
    : unreachable('Only a call composed through a requirement collects an array of its own.');
}

/** The arguments `items` pass, those of an array collected of them included, in order. */
export function argumentsOf(items: readonly RestItem[]): readonly number[] {
  return items.flatMap((item) => (item.kind === 'passed' ? [item.index] : argumentsOf(item.items)));
}

const parametersByArgument = new WeakMap<PartialBinding, ReadonlyMap<number, number>>();

/** By argument number, the parameter `binding` passes it to, a rest parameter's items included. */
export function parameterOfArgument(binding: PartialBinding): ReadonlyMap<number, number> {
  return memo(parametersByArgument, binding, () => {
    const parameters = new Map<number, number>();
    for (const [parameter, source] of binding.entries()) {
      if (source?.kind === 'argument') {
        parameters.set(source.index, parameter);
      } else if (source?.kind === 'rest') {
        for (const index of argumentsOf(source.items)) {
          parameters.set(index, parameter);
        }
      }
    }
    return parameters;
  });
}

/** Which parameter receives this argument as numbered inside the written parentheses. */
export function parameterOfWrittenArgument(call: ResolvedCall, index: number): number | undefined {
  return parameterOfArgument(call.binding).get(index + (call.receiver === undefined ? 0 : 1));
}

/** Whether `binding` passes every parameter the argument of its own number, so no default runs. */
export function passesAll(binding: Binding): boolean {
  return binding.every((source, index) => source.kind === 'argument' && source.index === index);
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
 * Which required function a requirement call calls: one a constraint requires, one a trait
 * requires that a union meets through its members, or one a computed type's bound requires.
 */
export type RequirementOrigin = ConstraintRequirement | MembersRequirement | ComputedRequirement;

/**
 * The `member`-th function of the trait of `constraint`, a constraint on `on`, a type parameter or
 * an `any` type, as `on` meets it: named by itself, never by its position among `on`'s, since an
 * instantiation of an `any` type drops a constraint the others now imply.
 */
export interface ConstraintRequirement {
  readonly kind: 'constraint';
  readonly on: TypeParameter | AnyType;
  readonly constraint: Constraint;
  readonly member: number;
}

/**
 * The `member`-th function of the trait of `through`, called on a value of `on`, a union whose
 * members each meet it, as a value of `through` would be (§6): the function of whichever member
 * the value is. `through` is the trait as `any` takes it, `any(Stringable)`, so each member reads
 * it alike; `on` is the union, or the one type an instantiation's substitution collapsed it into.
 * `on` may be a meet over a type not known yet too (proposal 21, Rule 6), whose instance meets the
 * trait as a union's member does, through its variance if need be, and is called alike.
 */
export interface MembersRequirement {
  readonly kind: 'members';
  readonly on: Type;
  readonly through: AnyType;
  readonly member: number;
}

/**
 * The `member`-th function of the trait of `through`, called on `on`, a type only an instantiation
 * decides: one computed from types not known yet (`T.Data`, §5.2; `S["meta"]`, §8.1), which meets
 * the trait as its bound or its struct constraint's entry says, or a difference over one, which
 * meets a derived trait by its form (`T - None`). `through` is the trait as `any` takes it. Each
 * instantiation makes `on` known, and the witness is that type's own, chosen then (coherent, §8.2).
 */
interface ComputedRequirement {
  readonly kind: 'computed';
  /** Such a type, or, closed inside an instance that makes it known in part, what it became. */
  readonly on: Type;
  readonly through: AnyType;
  readonly member: number;
}

/**
 * A call a body makes, and the node it makes it at; or a function it names as a value, which a
 * closure calls later, and the node naming it.
 */
export type MadeCall =
  | {
      readonly kind: 'call';
      readonly site: NodeOf<string>;
      readonly call: ResolvedCall;
      /** The role the language makes it in, where no call is written for it. */
      readonly role?: ImplicitRole;
    }
  | { readonly kind: 'value'; readonly site: FunctionNaming; readonly call: ResolvedCall };

/**
 * Per type parameter of a generic callee: for each of its constraints, in order, the call each
 * function of the constraint's trait resolves to, in the trait's order, then the getter meeting
 * each field the trait requires that the type stores none of (§8.2), which code reading the field
 * calls for its caller as it calls the functions.
 */
export type Witnesses = ReadonlyMap<TypeParameter, readonly (readonly ResolvedCall[])[]>;

/**
 * `call` and every call its witnesses make, at any depth: what code making `call` makes, since a
 * generic callee calls its constraints' witnesses for its caller (proposal 8, Rule 3).
 */
export function callsMadeWith(call: ResolvedCall): readonly ResolvedCall[] {
  return [call, ...[...call.witnesses.values()].flat(2).flatMap(callsMadeWith)];
}

/** The calls of declared functions among those code making `call` makes (`callsMadeWith`). */
export function functionCallsWithin(call: ResolvedCall): readonly FunctionCall[] {
  return callsMadeWith(call).filter((each) => each.kind === 'function');
}

/** Every call of a declared function `witnesses` make, nested ones included. */
export function witnessCallsOf(witnesses: Witnesses): readonly FunctionCall[] {
  return [...witnesses.values()].flat(2).flatMap(functionCallsWithin);
}

/**
 * The types `call` instantiates its function at, whose values the code making it handles (proposal
 * 8, Rule 3): its type arguments, and a requirement's `Self` and its trait's type parameters, which
 * its signature is read through.
 */
export function instantiatingTypesOf(call: ResolvedCall): readonly Type[] {
  return call.kind === 'requirement'
    ? [...call.substitution.values(), ...call.typeArguments]
    : call.typeArguments;
}

/**
 * Nodes the checker resolves to the function they call: a call, its trailing lambda among its
 * arguments (§6.5), an operator that calls a function (§10.2), indexing, which calls `op_index`, an
 * assignment, whose compound operator calls a function, and a member access reading a getter,
 * `x.g`, the call `g(x)` (§5.2). A function named as a value calls nothing where it stands
 * (`FunctionNaming`); a call of a function value resolves to none (`CheckedBody.valueCalls`), and a
 * call the language makes is implicit (`ImplicitRole`).
 */
export type ResolvedSite = NodeOf<
  'Call' | 'Binary' | 'Unary' | 'Assignment' | 'Index' | 'MemberAccess'
>;

/** Whether `site` calls what it resolves to, as a call does. */
export function isCalling(site: NodeOf<string>): site is Call {
  return site.kind === 'Call';
}

/**
 * What names functions as a value (§6.4), where the function it names is recorded: a name, `f`,
 * plain or qualified, `ns.f` or `T.f`, maybe given type arguments, `f<Int>`.
 */
export type FunctionNaming = Identifier | MemberAccess | TypeApplication;

/**
 * What a call the language makes for a construct, with no call written, does there
 * (resolution/applying/implicit.ts).
 */
export type ImplicitRole =
  /** `iterate`, which an iteration through a cursor calls on what it runs over (§8.4). */
  | 'iterate'
  /**
   * `onAwait`, which an `await` or a `select`'s case calls on what it waits on, with the wait's
   * resolver (proposal 8, Rule 5).
   */
  | 'onAwait'
  /**
   * The `op_compare` an ordering calls, which no operator's function stands for: a comparison's, a
   * range pattern's bound's, or an array pattern's length against its fixed count.
   */
  | 'compare'
  /** The `includes` an `in` or `not in` calls, at its right operand (§10.2). */
  | 'includes'
  /** An array pattern's reads of its array (§11.3): its length, an item, and the items between. */
  | 'length'
  | 'item'
  | 'rest'
  /** Writing an element of a place back, changed or whole, with `op_setIndex` (§10.2). */
  | 'write'
  /** The `default()` a map literal of a type other than `Map` starts from (§3.3). */
  | 'default'
  /** Assigning an entry of such a map literal with `op_setIndex`. */
  | 'insert';

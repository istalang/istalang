/**
 * Functions named as values (§6.4): which functions a name means, and which of them, chosen by the
 * function type expected, as a call passing that type's parameters would choose it
 * (../../../../resolution/choosing/choice.ts). A top-level function is named by its name, plain
 * (`inc`) or through a namespace (`math.inc`), a static function through its type
 * (`Duration.zero`), and a variant with fields, its enum's constructor (§5.3), qualified
 * (`Result.Ok`) or bare (`Ok`), whose enum is then the one the expected function type's result is:
 * a variant without fields is a value, never a function. Nothing here records or reports, so
 * checking a function value (constructs/expressions/access/function-values/function-values.ts) and
 * judging one a call is passed (constructs/expressions/postponed.ts) choose it alike.
 *
 * - The expected function type chooses among the functions named, and infers a generic one's type
 *   arguments from its parameters and its result (§8.1). A shorter function type leaves trailing
 *   parameters to their defaults, which the value computes at each call (§6.1), and a rest
 *   parameter is one array (binding/binding.ts). A top-level name also finds what
 *   argument-dependent lookup does from those types (§13.1).
 * - Type arguments written after the name (`parse<Int>`, `Result.Ok<Int, String>`) are taken as a
 *   call takes them (§8.1): they choose among the functions as the call's would, by their count,
 *   and fix the type parameters they give, the expected type inferring the rest.
 * - With no expected function type, only a lone function can be named, non-generic or given type
 *   arguments that suit it alone; any other name needs one (§6.4), which a call it is passed to
 *   gives (`functionsAccepted`). A lone one whose parameters don't take the expected type's is its
 *   own function all the same, so the type it is expected as reports the mismatch, as for any
 *   value.
 * - A function value's parameters take exactly the expected type's, with none of a call's
 *   conversions (§6.4): a value of `fn(Int?)` is no `fn(Int)`.
 * - A function's type as a value gives what its call gives, an async one's the future (§6.4).
 */

import { staticName } from '../../../../../../foundation/language/names/static-names.ts';
import type { FunctionsEntity } from '../../../../../binder/entities/functions.ts';
import type { Entity } from '../../../../../binder/entities/index.ts';
import type { VariantNaming } from '../../../../../binder/entities/types.ts';
import { directFunction } from '../../../../../binder/function-names.ts';
import type { TypeBinder } from '../../../../../syntax/declarations/binders.ts';
import {
  declaredFunctionName,
  fieldsFunctionOf,
} from '../../../../../syntax/declarations/field-defaults.ts';
import type { MemberAccess } from '../../../../../syntax/expressions/access/index.ts';
import type { Identifier } from '../../../../../syntax/tree/node.ts';
import type { BodyContext } from '../../../../contexts/body/body-context.ts';
import { searchSite, type UseSite } from '../../../../contexts/use-site.ts';
import { markMaking } from '../../../../resolution/applying/call-kinds.ts';
import { staticTargetOf } from '../../../../resolution/choosing/argument-homes.ts';
import {
  typeArgumentsInapplicability,
  writtenFor,
} from '../../../../resolution/choosing/binding/applicability.ts';
import type {
  CallArgument,
  SignatureSlot,
} from '../../../../resolution/choosing/binding/call-arguments.ts';
import { callMade } from '../../../../resolution/choosing/calls-made.ts';
import { type Candidate, staticCandidates } from '../../../../resolution/choosing/candidates.ts';
import {
  type Application,
  type Choice,
  chooseAsValue,
  signatureOf,
} from '../../../../resolution/choosing/choice.ts';
import type { ChosenInstantiation } from '../../../../resolution/chosen-instantiation.ts';
import { instantiate } from '../../../../resolution/conformance/conformance.ts';
import type { FunctionNaming } from '../../../../surface/calls/call-sites.ts';
import type { Admits } from '../../../../types/fitting/expected.ts';
import { expectedFunction, plainResultExpected } from '../../../../types/fitting/expected.ts';
import { type Substitution, substitute } from '../../../../types/parts/substitution.ts';
import { openKeysIn } from '../../../../types/parts/type-parts.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import { namedFunctionType } from '../../../../types/type/functions/function-types.ts';
import { resolvedInto } from '../../../../types/type/functions/futures.ts';
import type { FunctionType, Type } from '../../../../types/type/index.ts';
import { openKeyType } from '../../../../types/type/index.ts';
import { tupleElements } from '../../../../types/type/tuples.ts';
import type { TypeRules } from '../../../../types/type/type-rules.ts';
import { accessOwner } from '../../../../types/written/names/named-types.ts';
import { variantMeant } from '../../../variants/bare-variants.ts';
import { visibleFunctions } from './named-candidates.ts';

/**
 * Functions an expression names as a value: where, by what name in messages, which, and any type
 * arguments written after the name.
 */
export interface NamedFunctions {
  readonly site: FunctionNaming;
  readonly name: string;
  /** The functions it may mean where a value of `expected` is wanted. */
  readonly candidates: (expected: Type | undefined) => readonly Candidate[];
  readonly written?: readonly Type[] | undefined;
}

/**
 * The functions `node` names, when it names functions: a top-level name, plain or through a
 * namespace, a type's static functions, or a variant's constructor, with any type arguments written
 * after it; undefined for anything else.
 */
export function namedFunctions(
  context: BodyContext,
  node: FunctionNaming,
): NamedFunctions | undefined {
  if (node.kind === 'TypeApplication') {
    const named = namedFunctions(context, node.target);
    const written = node.typeArguments.map((argument) => context.resolveType(argument));
    return named === undefined ? undefined : { ...named, site: node, written };
  }
  if (node.kind === 'Identifier') {
    return namedBy(context, node, context.entityOf(node));
  }
  if (node.isOptional) {
    return undefined;
  }
  const owner = accessOwner(context, node);
  const qualified = context.entityOf(node.member);
  if (qualified !== undefined) {
    return namedBy(context, node, qualified);
  }
  const target = owner === undefined ? undefined : staticTargetOf(context.checker, owner);
  if (owner === undefined || target === undefined) {
    return undefined;
  }
  const name = node.member.text;
  const candidates = staticCandidates(context.checker, context.module, target, name);
  return candidates.length === 0
    ? undefined
    : { site: node, name: staticName(typeText(owner), name), candidates: () => candidates };
}

/** The functions `entity`, what `site` names, is: a top-level set, or a variant's constructor. */
function namedBy(
  context: BodyContext,
  site: Identifier | MemberAccess,
  entity: Entity | undefined,
): NamedFunctions | undefined {
  switch (entity?.kind) {
    case 'functions':
      return topLevelFunctions(context, site, entity);
    case 'variant':
    case 'variants':
      return variantConstructors(context, site, entity);
    default:
      return undefined;
  }
}

/** A top-level function set named at `site`: its overloads, and what ADL finds for a call. */
function topLevelFunctions(
  context: BodyContext,
  site: Identifier | MemberAccess,
  entity: FunctionsEntity,
): NamedFunctions {
  const name = site.kind === 'Identifier' ? site : site.member;
  return {
    site,
    name: name.text,
    candidates: () => visibleFunctions(context, site, entity),
  };
}

/**
 * The constructor a variant's name may mean (§5.3): a qualified variant's own, undefined for one
 * without fields, a value and never a function; or, for a bare name where a function is expected,
 * that of the variant its result means (../../../variants/bare-variants.ts): with none expected, or
 * a value of another type, a bare name is the variant itself.
 */
function variantConstructors(
  context: BodyContext,
  site: Identifier | MemberAccess,
  naming: VariantNaming,
): NamedFunctions | undefined {
  const { checker } = context;
  if (naming.kind === 'variant') {
    const constructs = fieldsFunctionOf(naming.enum, naming.variant);
    return constructs === undefined
      ? undefined
      : {
          site,
          name: declaredFunctionName(constructs),
          candidates: () => [directFunction(constructs)],
        };
  }
  return {
    site,
    name: naming.name,
    candidates: (expected) => {
      const result = plainResultExpected(expected, checker.fitting);
      const chosen = result && variantMeant(checker.inputs, naming, result);
      const constructs = chosen && fieldsFunctionOf(chosen.enum, chosen.variant);
      return constructs === undefined ? [] : [directFunction(constructs)];
    },
  };
}

/** Which parts of an expected type a call is still finding, as choosing asks them (§8.1). */
type OpenParts = (part: Type) => boolean;

/** Whether `type` mentions a part `isOpen` says a call is still finding. */
function mentionsOpen(type: Type, isOpen: OpenParts): boolean {
  return openKeysIn(type).some((parameter) => isOpen(openKeyType(parameter)));
}

/**
 * The function `named` means where a value of `shape` is expected while what it gives is still
 * open (constructs/expressions/postponed.ts): chosen by `shape`'s parameters, which are settled,
 * or, where `shape` ends in a pack, which gives no parameters to choose by, its lone function whole
 * (`loneFunction`), defaults included, so `fn(Int, Int = 3)` passed for a `Fn<A, R>` makes `A`
 * `(Int, Int)`; with its type parameters left the variables of its inference, those at the top of
 * its result standing there as a call's do, and its type as a value in them. Undefined when none
 * takes the parameters. It records and reports nothing.
 */
export function openedValue(
  context: BodyContext,
  named: NamedFunctions,
  shape: FunctionType,
): { readonly application: Application; readonly type: FunctionType } | undefined {
  const application =
    shape.pack === undefined
      ? chosenFor(context, named, shape)
      : loneFunction(context, named, shape);
  if (application === undefined) {
    return undefined;
  }
  const { inference, signature } = application;
  inference.expect(signature.result(), undefined);
  const placed = (declared: Type) => inference.open(declared);
  return {
    application,
    type: valueTypeOf(application, placed, placed(signature.kind())),
  };
}

/**
 * The function `named` means taking `shape`'s parameters, else its lone function (`loneFunction`),
 * whatever its parameters are.
 */
export function chosenValue(
  context: BodyContext,
  named: NamedFunctions,
  shape: FunctionType | undefined,
): Application | undefined {
  const chosen = shape === undefined ? undefined : chosenFor(context, named, shape);
  return chosen ?? loneFunction(context, named, shape);
}

/** A function named as a value, instantiated, and its type as one. */
export interface MadeValue {
  readonly instantiation: ChosenInstantiation;
  readonly type: FunctionType;
}

/**
 * `application` instantiated at `site`, its result expected to be `result`, with its type as a
 * value; undefined when it can't be, which `site` reports. A function giving no future is expected
 * to give the value of a future `result` is, which its value is made (§6.4).
 */
export function instantiatedValue(
  context: BodyContext,
  application: Application,
  site: UseSite,
  result: Type | undefined,
): MadeValue | undefined {
  const gives = application.signature.result();
  const resolved =
    result === undefined ? undefined : resolvedInto(gives, result, context.checker.fitting);
  application.inference.expect(gives, resolved ?? result);
  return madeValue(context, application, site);
}

/**
 * `application` instantiated at `site` as its inference settled, with its type as a value;
 * undefined when it can't be, which `site` reports. The value makes the call when called, so its
 * mark allows what the call relies on (Rule 3), its constraints' witnesses among it.
 */
export function madeValue(
  context: BodyContext,
  application: Application,
  site: UseSite,
): MadeValue | undefined {
  const { checker } = context;
  const instantiation = instantiate(site, application);
  if (instantiation === undefined) {
    return undefined;
  }
  const placed = (declared: Type) =>
    substitute(declared, instantiation.substitution, checker.typeRules);
  const call = callMade(application, instantiation);
  const holder = `'${declaredFunctionName(call.function)}'`;
  const mark = markMaking(
    checker,
    { call, holder, report: site.report },
    placed(application.signature.kind()),
  );
  return { instantiation, type: valueTypeOf(application, placed, mark) };
}

/**
 * The type of `application`'s function as a value of `mark`, each type it declares `placed` as the
 * value has it: instantiated, or open in its inference. Its parameters are those its arguments
 * fill, a pack's last, and its result what its call gives.
 */
function valueTypeOf(
  { signature, binding }: Application,
  placed: (declared: Type) => Type,
  mark: Type,
): FunctionType {
  const pack = signature.parameters.find((slot) => slot.rest?.kind === 'pack');
  return namedFunctionType({
    mark,
    parameters: signature.parameters
      .filter((slot, index) => slot !== pack && binding[index]?.kind === 'argument')
      .map((slot) => ({ type: placed(slot.type), passing: slot.passing })),
    pack: pack === undefined ? undefined : placed(pack.type),
    result: placed(signature.result()),
  });
}

/**
 * For functions named as an argument, the function types they can be passed as, so the call
 * decides which (§8.1): those whose parameters choose one that, instantiated, fits the type, or,
 * while the call is still finding a parameter's type, those whose count one takes. Undefined for a
 * lone function of one type of its own (`hasOwnType`); a lone one with defaults or a rest fits the
 * types leaving them out too (§6.4), and one whose written type arguments leave a defaulted type
 * parameter open takes it from the type it is passed as (§8.1), so the call decides it, and one
 * nothing gives the parameters of is its whole function (constructs/expressions/postponed.ts).
 */
export function functionsAccepted(context: BodyContext, named: NamedFunctions): Admits | undefined {
  const lone = loneFunction(context, named, undefined);
  if (lone !== undefined && hasOwnType(lone)) {
    return undefined;
  }
  return (expected, isOpen) => {
    const shape = expectedFunction(expected);
    if (shape === undefined) {
      return false;
    }
    const isFinding =
      shape.pack !== undefined || shape.parameters.some(({ type }) => mentionsOpen(type, isOpen));
    return isFinding
      ? takesCount(context, named, shape)
      : takesValue(context, named, shape, isOpen);
  };
}

/**
 * Whether one of the functions `named` means takes `shape`'s parameters, all known, and, where what
 * it gives is known whole, gives a value that fits it; what is still open of it the scope decides.
 */
function takesValue(
  context: BodyContext,
  named: NamedFunctions,
  shape: FunctionType,
  isOpen: OpenParts,
): boolean {
  const application = chosenFor(context, named, shape);
  if (application === undefined || mentionsOpen(shape.result, isOpen)) {
    return application !== undefined;
  }
  const { checker } = context;
  const value = instantiatedValue(context, application, searchSite(checker), shape.result)?.type;
  return value !== undefined && checker.fitOf(value, shape) !== undefined;
}

/**
 * Whether `application`, of a lone function, is one function type of its own: none of its
 * parameters may be left out, nor any of its type parameters still be open.
 */
function hasOwnType({ signature, inference }: Application): boolean {
  return (
    signature.parameters.every((slot) => !slot.hasDefault && slot.rest === undefined) &&
    signature.typeParameters.every((parameter) => inference.boundOf(parameter) !== undefined)
  );
}

/** Whether one of the functions `named` means takes as many parameters as `shape`, or a pack. */
function takesCount(context: BodyContext, named: NamedFunctions, shape: FunctionType): boolean {
  const candidates = named.candidates(shape);
  if (shape.pack !== undefined) {
    return candidates.length > 0;
  }
  const arguments_ = shape.parameters.map((slot) => ({
    type: undefined,
    passing: slot.passing.kind,
  }));
  const given = {
    written: named.written,
    site: named.site,
  };
  return chooseAsValue(context.checker, candidates, arguments_, given).kind !== 'none';
}

/**
 * The application of the one function `named` means where `shape` is expected, whatever its
 * parameters are: its one candidate, when that isn't generic; or, given type arguments, the one
 * candidate they suit, as they would a call's (§8.1).
 */
function loneFunction(
  context: BodyContext,
  named: NamedFunctions,
  shape: FunctionType | undefined,
): Application | undefined {
  const candidates = named.candidates(shape);
  if (named.written === undefined && candidates.length > 1) {
    return undefined;
  }
  const [only, ...others] = candidates.flatMap((candidate) => {
    const choice = ownChoice(context, candidate, named);
    return choice.kind === 'chosen' ? [choice.application] : [];
  });
  return others.length === 0 ? only : undefined;
}

/**
 * How `candidate` takes its own parameters given the type arguments written after `named`
 * (`ownArguments`): type arguments it can't take are refused as a call's are (§8.1); else it takes
 * them only when they and the defaults give every type parameter, a pack's included, since only
 * an expected type instantiates a generic function further; with none written, only a non-generic
 * one takes them.
 */
export function ownChoice(
  context: BodyContext,
  candidate: Candidate,
  { written }: NamedFunctions,
): Choice {
  const { checker } = context;
  const { declaration, requirement } = candidate;
  const signature = signatureOf(checker, declaration, requirement?.substitution);
  const counted = typeArgumentsInapplicability(signature, written);
  if (counted !== undefined) {
    return { kind: 'none', reasons: [counted] };
  }
  const given = writtenFor(signature, written);
  const isOpen = (parameter: TypeBinder) =>
    given === undefined || (!given.has(parameter) && parameter.defaultType === undefined);
  if (signature.typeParameters.some(isOpen)) {
    return { kind: 'none', reasons: [] };
  }
  const arguments_ = signature.parameters.flatMap((slot) =>
    ownArguments(slot, given, checker.typeRules),
  );
  return chooseAsValue(checker, [candidate], arguments_, { written });
}

/**
 * The arguments that pass `slot` its own type: as declared, with no type arguments `written`; with
 * them, an argument whose type the instantiation decides, which fits any type, as counting
 * parameters takes them (`takesCount`), but for a pack's rest, which they write: a tuple's items,
 * one by one, or another pack's value, spread (§8.1).
 */
function ownArguments(
  slot: SignatureSlot,
  written: Substitution | undefined,
  rules: TypeRules,
): readonly CallArgument[] {
  const passing = slot.passing.kind;
  if (written === undefined) {
    return [{ type: slot.type, passing }];
  }
  if (slot.rest?.kind !== 'pack') {
    return [{ type: undefined, passing }];
  }
  const pack = substitute(slot.type, written, rules);
  const items = tupleElements(pack);
  return items === undefined
    ? [{ type: pack, passing, isSpread: true }]
    : items.map((item) => ({ type: item, passing }));
}

/**
 * The function `named` means that takes `shape`'s parameters, as a call passing them would choose
 * it; none for a shape ending in a pack, whose parameters are known only once a function is chosen
 * (§8.1). A parameter bounds a type parameter from below, as an argument does, so the shape's
 * result can still choose it (§8.1 rule 2, `instantiatedValue`): `mk<T>(x: T?) -> Box<T>` as a
 * `fn(String?) -> Box<String?>` is `mk<String?>`, where taking `String?` exactly would fix `T` to
 * `String`.
 */
function chosenFor(
  context: BodyContext,
  named: NamedFunctions,
  shape: FunctionType,
): Application | undefined {
  if (shape.pack !== undefined) {
    return undefined;
  }
  const arguments_ = shape.parameters.map((slot) => ({
    type: slot.type,
    passing: slot.passing.kind,
  }));
  const candidates = named.candidates(shape);
  const choice = chooseAsValue(context.checker, candidates, arguments_, {
    written: named.written,
    site: named.site,
  });
  return choice.kind === 'chosen' ? choice.application : undefined;
}

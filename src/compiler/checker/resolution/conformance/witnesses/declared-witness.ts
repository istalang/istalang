/**
 * Finding the function declared to meet a trait's requirement for a type (§8.2): chosen among the
 * witness candidates (choosing/candidates.ts) as a function value fitting the required function
 * type is (proposal 22, Rule 1; §6.4), the closest of several, by the required parameter types:
 * each fitting contravariantly but the one saying whose function it is, the receiver or else the
 * first of the type itself (`ownerSlotOf`), and a `&`, a place (§7.3), taken exactly: a type meets
 * a trait only with its own functions, so `fn op_add(left: Money?, right: Money?)` is the
 * optional's, and `Never`, which any parameter takes, meets `Addable` with none of `Int`'s. Its
 * result is judged once it is instantiated (../conformance.ts). A member
 * with no function of its own meets the trait through one declared for a union naming no type
 * parameter that holds it, its receiver passed as the union's (`coveredUnion`): coherence asks one
 * witness per type, so two such tying are refused at their declarations
 * (constructs/declarations/functions/witness-overlaps.ts). One declared for a union naming a type
 * parameter is the union's alone, never a member's own (`isOwnFor`). A field a trait requires and
 * the type stores none of is met so by a getter, read as `fn get name(self: Self)` giving the
 * field's type would be. Conformance builds on it (../conformance.ts); a derived codec or default
 * may stand only where none is declared. The witness chosen is then judged by what choosing can't
 * tell (`witnessMisfit`), its `confined` claim and the context it reads, so a declared function
 * falling short is reported as the witness it is, never passed over for a derived one.
 *
 * A lone literal type's value is its base's (§4.3), so a parameter of a literal type taken by value
 * is taken as its base: `"draft"` meets `Stringable` with `String`'s `toString`. Through `&` a
 * place has its type exactly (§7.3), and the base's function could write any value of the base
 * there, so a `&Self` parameter stays the literal. A requirement giving `Self` still gives the
 * base, which is no literal, so it isn't met that way either.
 */

import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { searchSite } from '../../../contexts/use-site.ts';
import type { ResolvedCall } from '../../../surface/calls/resolved-call.ts';
import { callSubstitution } from '../../../surface/calls/witness-closing/index.ts';
import type { RequiredField } from '../../../surface/fields/checked-field.ts';
import { equivalent } from '../../../types/algebra/questions.ts';
import { contextUnfilled } from '../../../types/fitting/fit/conversions/contexts.ts';
import { memberHolding } from '../../../types/identity/identity.ts';
import { isMarkVariable } from '../../../types/marks/marks.ts';
import { type Substitution, substitute } from '../../../types/parts/substitution.ts';
import { openKeysIn } from '../../../types/parts/type-parts.ts';
import { traitBoundSubstitution } from '../../../types/traits/trait-bounds/index.ts';
import { getterResultFor, requiredFunctionsOf } from '../../../types/traits/trait-record.ts';
import { mustHold } from '../../../types/type/answers.ts';
import { isSimpleMark, simpleMark } from '../../../types/type/functions/code-marks.ts';
import { plainValue, wordsWithin } from '../../../types/type/functions/passing.ts';
import type { FieldMember, TraitBound, Type, UnionType } from '../../../types/type/index.ts';
import { baseOf } from '../../../types/type/literals.ts';
import { unfolded } from '../../../types/type/recursive-types.ts';
import { isTrait } from '../../../types/type/traits/trait.ts';
import { leastMarkMaking } from '../../applying/call-marks.ts';
import type { CallArgument } from '../../choosing/binding/call-arguments.ts';
import type { Candidate } from '../../choosing/candidates.ts';
import {
  type Choice,
  candidateSignature,
  chooseAsValue,
  type Signature,
  signatureOf,
} from '../../choosing/choice.ts';
import { fieldGetterCandidates, witnessCandidates } from '../../choosing/static-candidates.ts';
import { type ArgumentGoals, rootGoalsAt } from './root-goals.ts';
import { selfDefaultOf } from './self-defaults.ts';
import type { WitnessOutcome } from './witness-outcomes.ts';

/**
 * Whether a function declared for `type` meets one that `traitBound` requires, whether or not its
 * own trait bounds are met: a declared witness, which nothing derived may stand beside.
 */
export function declaresWitness(
  checker: CheckerContext,
  type: Type,
  traitBound: TraitBound,
): boolean {
  const substitution = traitBoundSubstitution(traitBound, type);
  const goals = rootGoalsAt(searchSite(checker));
  return requiredFunctionsOf(checker, traitBound.trait).some((declaration) => {
    const required = requiredSignatureOf(checker, declaration, substitution);
    return chooseWitness(checker, type, required, goals).kind !== 'none';
  });
}

/**
 * The function declared to meet `required`, a requirement mapped for `type`: chosen among the
 * witness candidates by the required parameter types, taken as `chooseWitnessAmong` says and bound as a
 * function value is, a rest parameter one array, since a call through the requirement passes it so
 * (§8.2); else,
 * for a member, among those declared for a union holding it (`coveredUnion`). Each candidate's
 * bounds are judged by `goals`, as the search asking judges them.
 */
export function chooseWitness(
  checker: CheckerContext,
  type: Type,
  required: Signature & RequiredSignature,
  goals: ArgumentGoals,
): Choice {
  const parameterTypes = required.parameters.map((parameter) => parameter.type);
  const candidates = witnessCandidates(checker, type, {
    required: required.declaration,
    parameterTypes,
  });
  const wanted = { type, signature: required };
  const ownCandidates = candidates.filter((candidate) => isOwnFor(checker, candidate, type));
  const own = chooseWitnessAmong(checker, ownCandidates, wanted, goals);
  if (own.kind !== 'none') {
    return own;
  }
  const covering = candidates.filter((candidate) => {
    const union = coveredUnion(checker, candidate.declaration);
    return union !== undefined && memberHolding(union, type) !== undefined;
  });
  return covering.length === 0
    ? own
    : chooseWitnessAmong(checker, covering, { ...wanted, asMember: true }, goals);
}

/**
 * The union `declaration` is declared for, whose members with no function of their own meet a
 * trait through it (§8.2): its receiver's (`receivedUnion`), naming no type parameter; none for any
 * other function. A union naming one covers nothing, `None` in `toJson<T>(self: T?)` included,
 * since no member instantiates `T` there.
 */
export function coveredUnion(
  checker: CheckerContext,
  declaration: FunctionDeclaration,
): UnionType | undefined {
  const received = receivedUnion(checker, declaration);
  return received?.generic === false ? received.union : undefined;
}

/**
 * Whether `candidate` may be `type`'s own witness: one whose receiver's union names a type
 * parameter is the union's alone (§8.2), so it is no witness of a type that is no union, as `None`
 * isn't of `describe<T>(self: T?)`.
 */
function isOwnFor(checker: CheckerContext, candidate: Candidate, type: Type): boolean {
  const received = receivedUnion(checker, candidate.declaration);
  return received?.generic !== true || unfolded(type).kind === 'union';
}

/**
 * The union `declaration`'s receiver takes by value, unfolded (§4.6), and whether it names a type
 * parameter, which makes it a function for the union alone (§8.2); none for any other function.
 */
function receivedUnion(
  checker: CheckerContext,
  declaration: FunctionDeclaration,
): { readonly union: UnionType; readonly generic: boolean } | undefined {
  const [receiver] = signatureOf(checker, declaration).parameters;
  if (
    declaration.owner !== undefined ||
    receiver?.isReceiver !== true ||
    receiver.passing.kind === 'reference'
  ) {
    return undefined;
  }
  const type = unfolded(receiver.type);
  return type.kind === 'union' ? { union: type, generic: openKeysIn(type).length > 0 } : undefined;
}

/**
 * What a witness is chosen and judged by: a required function's signature
 * (`requiredSignatureOf`), or a required field's read as a getter's call (`fieldGetterSignature`),
 * with the parameter saying whose function a witness is (`owner`, taken exactly; none where no
 * parameter says it).
 */
export type RequiredSignature = Pick<
  Signature,
  'typeParameters' | 'parameters' | 'result' | 'mark'
> & { readonly owner: number | undefined };

/** The required function `declaration` mapped by `substitution`, as a witness is chosen by. */
export function requiredSignatureOf(
  checker: CheckerContext,
  declaration: FunctionDeclaration,
  substitution: Substitution,
): Signature & RequiredSignature {
  const signature = signatureOf(checker, declaration, substitution);
  return { ...signature, owner: ownerSlotOf(checker, declaration) };
}

/**
 * A witness wanted: of `type`, meeting `signature`, a requirement mapped for it; `asMember` where
 * `type` is a member of the union the witness takes, which its receiver is passed as.
 */
export interface WantedWitness {
  readonly type: Type;
  readonly signature: RequiredSignature;
  readonly asMember?: boolean;
}

/**
 * A field a trait requires read as the getter meeting it is called (§8.2): on `self`, by value,
 * giving `fieldType`, an unmarked requirement, since any code reads a field.
 */
export function fieldGetterSignature(self: Type, fieldType: () => Type): RequiredSignature {
  const receiver = { name: undefined, type: self, passing: plainValue, isReceiver: true };
  return {
    owner: 0,
    typeParameters: [],
    parameters: [{ ...receiver, hasDefault: false, rest: undefined }],
    result: fieldType,
    mark: () => simpleMark,
  };
}

/**
 * The getter declared to meet `required`'s field for `type`, which stores none of its name
 * (§8.2): chosen among the getters beside `type` or the trait as a witness of its read is.
 */
export function chooseFieldGetter(
  checker: CheckerContext,
  type: Type,
  { traitBound, getter }: RequiredField,
  goals: ArgumentGoals,
): { readonly choice: Choice; readonly signature: RequiredSignature } {
  const signature = fieldGetterSignature(type, () =>
    getterResultFor(checker, traitBound, getter, type),
  );
  const candidates = fieldGetterCandidates(checker, type, {
    trait: traitBound.trait,
    name: getter.name,
  });
  const choice = chooseWitnessAmong(checker, candidates, { type, signature }, goals);
  return { choice, signature };
}

/**
 * `chooseWitness` among `candidates`, as a witness is chosen wherever they come from: only those
 * whose kind may meet the requirement's (`meetsRequirementMark`) and whose by-value parameters
 * write no word the requirement's don't (a witness may do less, §6.4), each parameter fitting
 * contravariantly but a `&` and the owner's (`ownerSlotOf`), taken exactly. One generic over its
 * mark is judged once its instantiation is chosen (../conformance.ts).
 */
export function chooseWitnessAmong(
  checker: CheckerContext,
  given: readonly Candidate[],
  { type, signature: required, asMember = false }: WantedWitness,
  goals: ArgumentGoals,
): Choice {
  const candidates = given.filter((candidate) => {
    const signature = candidateSignature(checker, candidate);
    const kind = signature.mark();
    return (
      (isMarkVariable(checker, kind) || meetsRequirementMark(checker, required, kind, type)) &&
      wordsWithin(signature.parameters, required.parameters)
    );
  });
  const callArguments = required.parameters.map((slot, index): CallArgument => {
    const { type: each, passing, isReceiver } = slot;
    const byReference = passing.kind === 'reference';
    const exact = byReference || index === required.owner;
    return {
      type: exact && !byReference ? baseOf(each) : each,
      passing: passing.kind,
      exact: exact && !(asMember && isReceiver),
    };
  });
  return chooseAsValue(checker, candidates, callArguments, { boundGoals: goals });
}

/**
 * Which of `declaration`'s parameters says whose function a witness is: the receiver, or else the
 * first declared as the type meeting the trait before its mapping, `Self` or a trait parameter
 * defaulting to it (`Addable<T = Self>`); none where no parameter is either.
 */
function ownerSlotOf(
  checker: CheckerContext,
  declaration: FunctionDeclaration,
): number | undefined {
  const index = signatureOf(checker, declaration).parameters.findIndex(
    ({ type, isReceiver }) =>
      isReceiver ||
      (type.kind === 'parameter' &&
        (isTrait(type.declaration) ||
          (type.declaration.kind === 'TypeBinder' &&
            selfDefaultOf(checker, type.declaration) !== undefined))),
  );
  return index === -1 ? undefined : index;
}

/**
 * Whether `call`, a witness chosen and instantiated to meet `required` for `self`, meets its kind
 * as the instantiation makes it: by the least mark of code making it, which one generic over its
 * mark is decided only here, and which its own witnesses and type arguments raise, since a call
 * through the requirement makes those too (Rule 3).
 */
export function instanceMeetsKind(
  checker: CheckerContext,
  required: Pick<RequiredSignature, 'mark'>,
  call: ResolvedCall,
  self: Type,
): boolean {
  const mark = leastMarkMaking(checker, call);
  return mark !== undefined && meetsRequirementMark(checker, required, mark, self);
}

/**
 * How `call`, the witness chosen for `required`, falls short of it where its choice can't tell:
 * `confined`, a written claim fitted as words are, which a search infers for no witness; or a
 * context field it reads that the requirement's doesn't give (`unprovidedContextOf`). None where
 * it meets it.
 */
export function witnessMisfit(
  checker: CheckerContext,
  required: Signature,
  call: ResolvedCall,
): WitnessOutcome | undefined {
  const witness = call.function;
  if (required.declaration.isConfined && !witness.isConfined) {
    return { kind: 'unconfined', witness };
  }
  const [field] = unprovidedContextOf(checker, required, call);
  return field === undefined ? undefined : { kind: 'unprovidedContext', field };
}

/**
 * The fields of the context `call`, a witness, reads that `required`'s context doesn't fill
 * (§6.1 "Fitting"), as a function value fits a function type: a call through the requirement
 * fills only the requirement's context. A context an instantiation decides, either's, is judged
 * where it is spread, never here.
 *
 * Conformance reads the witness's context as declared: an inferred one, which solving its body
 * decides, is judged by the final pass of the body choosing it (`inferredWitnessMisfits`), since a
 * witness whose body needs its own conformance, as a recursive type's, would read its body while
 * checking it.
 */
function unprovidedContextOf(
  checker: CheckerContext,
  required: Pick<Signature, 'context'>,
  call: ResolvedCall,
): readonly FieldMember[] {
  const declared = checker.declaredContextOf(call.function);
  return declared?.kind === 'inferred'
    ? []
    : unfilledByRequirement(checker, required, call, declared?.type);
}

/** The fields `own`, the context of `call`, a witness, holds that `required`'s doesn't fill. */
export function unfilledByRequirement(
  checker: CheckerContext,
  required: Pick<Signature, 'context'>,
  call: ResolvedCall,
  own: Type | undefined,
): readonly FieldMember[] {
  const needed = own && substitute(own, callSubstitution(call), checker.typeRules);
  const fits = (found: Type, wanted: Type) => checker.fitOf(found, wanted) !== undefined;
  return contextUnfilled(needed, required.context?.written, fits) ?? [];
}

/**
 * Whether a witness of kind `given` meets the kind of `required`, as its conformance instantiates
 * it, for `self`, the type meeting it (proposal 8, Rule 4): a simple
 * witness meets any, one of the requirement's kind meets it, and an unmarked requirement is met by
 * a witness of the kind `self`'s values are of, which handles that type's own data: `Socket`'s
 * `live fn dispose` meets `Disposable`'s unmarked one. A requirement of a kind is met by nothing of
 * the other, whatever `self` holds.
 */
function meetsRequirementMark(
  checker: Pick<CheckerContext, 'typeRules' | 'valueKindsOf'>,
  required: Pick<Signature, 'mark'>,
  given: Type,
  self: Type,
): boolean {
  // Most witnesses are simple: only one of a kind needs the requirement's, mapped for its trait.
  if (isSimpleMark(given)) {
    return true;
  }
  const kind = required.mark();
  const same = (one: Type, other: Type) =>
    mustHold(equivalent(one, other, checker.typeRules), 'fails');
  return same(given, kind) || (isSimpleMark(kind) && same(checker.valueKindsOf(self), given));
}

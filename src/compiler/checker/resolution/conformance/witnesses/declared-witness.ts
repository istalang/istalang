/**
 * Finding the function declared to meet a trait's requirement for a type (§8.2): chosen among the
 * witness candidates (choosing/candidates.ts) by the required parameter types, taken exactly, so a
 * function taking the type only once wrapped into an optional is one for the optional. A member
 * with no function of its own meets the trait through one declared for a union naming no type
 * parameter that holds it, its receiver passed as the union's (`coveredUnion`): coherence asks one
 * witness per type, so two such tying are refused at their declarations
 * (constructs/declarations/functions/witness-overlaps.ts). One declared for a union naming a type
 * parameter is the union's alone, never a member's own (`isOwnFor`). A field a trait requires and the type
 * stores none of is met so by a getter, read as `fn get name(self: Self)` giving the field's type
 * would be. Conformance builds on it (../conformance.ts); a derived codec or default may stand only
 * where none is declared.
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
import type { RequiredField } from '../../../surface/fields/checked-field.ts';
import { equivalent } from '../../../types/algebra/questions.ts';
import { memberHolding } from '../../../types/identity/identity.ts';
import { isMarkVariable, isSimpleMark } from '../../../types/marks/marks.ts';
import { openKeysIn } from '../../../types/parts/type-parts.ts';
import {
  constraintSubstitution,
  requiredFunctions,
} from '../../../types/traits/constraints/index.ts';
import { requiredFieldType } from '../../../types/traits/constraints/required-members.ts';
import { mustHold } from '../../../types/type/answers.ts';
import { unfolded } from '../../../types/type/computed-types.ts';
import type { Constraint, Type, UnionType } from '../../../types/type/index.ts';
import { baseOf } from '../../../types/type/literals.ts';
import { simpleMark } from '../../../types/type/mark-orders.ts';
import { leastMarkMaking } from '../../applying/call-kinds.ts';
import type { CallArgument } from '../../choosing/binding/call-arguments.ts';
import {
  type Candidate,
  fieldGetterCandidates,
  witnessCandidates,
} from '../../choosing/candidates.ts';
import {
  type Choice,
  candidateSignature,
  chooseAsValue,
  type Signature,
  signatureOf,
} from '../../choosing/choice.ts';
import { type ArgumentGoals, rootGoalsAt } from './root-goals.ts';

/**
 * Whether a function declared for `type` meets one that `constraint` requires, whether or not its
 * own constraints are met: a declared witness, which nothing derived may stand beside.
 */
export function declaresWitness(
  checker: CheckerContext,
  type: Type,
  constraint: Constraint,
): boolean {
  const substitution = constraintSubstitution(constraint, type);
  const goals = rootGoalsAt(searchSite(checker));
  return requiredFunctions(constraint.trait).some((declaration) => {
    const required = signatureOf(checker, declaration, substitution);
    return chooseWitness(checker, type, required, goals).kind !== 'none';
  });
}

/**
 * The function declared to meet `required`, a requirement mapped for `type`: chosen among the
 * witness candidates by the required parameter types, taken exactly and bound as a function value
 * is, a rest parameter one array, since a call through the requirement passes it so (§8.2); else,
 * for a member, among those declared for a union holding it (`coveredUnion`). Each candidate's
 * bounds are judged by `goals`, as the search asking judges them.
 */
export function chooseWitness(
  checker: CheckerContext,
  type: Type,
  required: Signature,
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
  if (declaration.owner !== undefined || receiver?.isReceiver !== true || receiver.reference) {
    return undefined;
  }
  const type = unfolded(receiver.type);
  return type.kind === 'union' ? { union: type, generic: openKeysIn(type).length > 0 } : undefined;
}

/**
 * What a witness is chosen and judged by: a required function's signature, or a required field's
 * read as a getter's call (`fieldGetterSignature`), which has no declaration.
 */
export type RequiredSignature = Pick<
  Signature,
  'typeParameters' | 'parameters' | 'result' | 'kind'
>;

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
  const receiver = { name: undefined, type: self, reference: false, isReceiver: true };
  return {
    typeParameters: [],
    parameters: [{ ...receiver, hasDefault: false, rest: undefined }],
    result: fieldType,
    kind: () => simpleMark,
  };
}

/**
 * The getter declared to meet `required`'s field for `type`, which stores none of its name
 * (§8.2): chosen among the getters beside `type` or the trait as a witness of its read is.
 */
export function chooseFieldGetter(
  checker: CheckerContext,
  type: Type,
  { constraint, field }: RequiredField,
  goals: ArgumentGoals,
): { readonly choice: Choice; readonly signature: RequiredSignature } {
  const signature = fieldGetterSignature(type, () =>
    requiredFieldType(checker, constraint, field, type),
  );
  const name = field.name.text;
  const candidates = fieldGetterCandidates(checker, type, { trait: constraint.trait, name });
  const choice = chooseWitnessAmong(checker, candidates, { type, signature }, goals);
  return { choice, signature };
}

/**
 * `chooseWitness` among `candidates`, as a witness is chosen wherever they come from: only those
 * whose kind may meet the requirement's (`meetsRequirementKind`); one generic over its mark is
 * judged once its instantiation is chosen (../conformance.ts).
 */
export function chooseWitnessAmong(
  checker: CheckerContext,
  given: readonly Candidate[],
  { type, signature: required, asMember = false }: WantedWitness,
  goals: ArgumentGoals,
): Choice {
  const candidates = given.filter((candidate) => {
    const kind = candidateSignature(checker, candidate).kind();
    return isMarkVariable(checker, kind) || meetsRequirementKind(checker, required, kind, type);
  });
  const callArguments = required.parameters.map(
    ({ type: each, reference }, index): CallArgument => ({
      type: !reference && each.kind === 'literal' ? baseOf(each) : each,
      passing: reference ? 'reference' : 'value',
      exact: !(asMember && index === 0),
    }),
  );
  return chooseAsValue(checker, candidates, callArguments, { boundGoals: goals });
}

/**
 * Whether `call`, a witness chosen and instantiated to meet `required` for `self`, meets its kind
 * as the instantiation makes it: by the least mark of code making it, which one generic over its
 * mark is decided only here, and which its own witnesses and type arguments raise, since a call
 * through the requirement makes those too (Rule 3).
 */
export function instanceMeetsKind(
  checker: CheckerContext,
  required: Pick<RequiredSignature, 'kind'>,
  call: ResolvedCall,
  self: Type,
): boolean {
  const mark = leastMarkMaking(checker, call);
  return mark !== undefined && meetsRequirementKind(checker, required, mark, self);
}

/**
 * Whether a witness of kind `given` meets the kind of `required`, as its conformance instantiates
 * it, for `self`, the type meeting it (proposal 8, Rule 4): a simple
 * witness meets any, one of the requirement's kind meets it, and an unmarked requirement is met by
 * a witness of the kind `self`'s values are of, which handles that type's own data: `Socket`'s
 * `live fn dispose` meets `Disposable`'s unmarked one. A requirement of a kind is met by nothing of
 * the other, whatever `self` holds.
 */
function meetsRequirementKind(
  checker: Pick<CheckerContext, 'typeRules' | 'valueKindsOf'>,
  required: Pick<Signature, 'kind'>,
  given: Type,
  self: Type,
): boolean {
  // Most witnesses are simple: only one of a kind needs the requirement's, mapped for its trait.
  if (isSimpleMark(given)) {
    return true;
  }
  const kind = required.kind();
  const same = (one: Type, other: Type) =>
    mustHold(equivalent(one, other, checker.typeRules), 'fails');
  return (
    same(given, kind) ||
    (isSimpleMark(kind) && checker.valueKindsOf(self).some((each) => same(each, given)))
  );
}

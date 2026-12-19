/**
 * What a value of a type has, by name, as a module sees it: its fields and variants as its layout
 * has them, a tuple's elements as fields named by position (`t.0`, §4.5), or the fields its
 * constraints require; the static functions a call through it may choose, its methods, its
 * getters, and its keyed indexes' keys, read as fields are (§5.2, §10.2).
 *
 * Methods and getters are what a member's name means through a value of the type
 * (resolution/choosing/members/member-meaning.ts), the one answer a read and a call give, each kept
 * where its `self` takes the value with its constraints met; statics are what a static call may
 * choose (resolution/choosing/candidates.ts). The call's other arguments are aside, since
 * completing a call needn't know them yet.
 *
 * Read through a member access, a method taking `&self` counts only where the access is a place,
 * as for a call (resolution/choosing/candidates.ts `callableThrough`). A value of an enum its tests
 * left some variants alone has the fields those share (proposal 19, Rule 3), as a read finds them.
 *
 * A type that stops an operation (constructs/expressions/stopped-operations.ts) has no members: the
 * error type, whose value isn't known, and `Never`, which has none (the inside of a `?.` on a value
 * always `none`). A member access through either is checked no further, so offering any member
 * would mislead.
 */

import { uniqueFunctions } from '../../binder/function-names.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type { NumericSource } from '../../syntax/expressions/literals/numbers.ts';
import { stops } from '../constructs/expressions/stopped-operations.ts';
import type { CheckerContext } from '../contexts/context.ts';
import { type Candidate, callableThrough } from '../resolution/choosing/candidates.ts';
import { candidateSignature } from '../resolution/choosing/choice.ts';
import { keyedReadType, keyNamesOf } from '../resolution/choosing/members/keyed-indexes.ts';
import {
  callClashOf,
  type NameKinds,
  readClashOf,
} from '../resolution/choosing/members/member-clashes.ts';
import { everyMember } from '../resolution/choosing/members/member-meaning.ts';
import { selfInference } from '../resolution/choosing/members/receivers.ts';
import { staticCandidatesThrough } from '../resolution/choosing/static-candidates.ts';
import type { LookupQueries, ReadMember, TypeMembers } from '../surface/denotation.ts';
import { namedStorage } from '../surface/fields/checked-field.ts';
import { nameableField } from '../surface/fields/checked-keys.ts';
import { fieldsSharedBy } from '../surface/fields/named-variants.ts';
import type { TypedProducer } from '../types/fitting/producer.ts';
import { substitute } from '../types/parts/substitution.ts';
import { associatedDeclarationsOn } from '../types/traits/conditions/known.ts';
import { fieldMembersOf } from '../types/traits/fields/field-reads.ts';
import type { Type } from '../types/type/index.ts';

const noMembers: TypeMembers = {
  fields: [],
  variants: [],
  methods: [],
  getters: [],
  keys: [],
  statics: [],
  associatedTypes: [],
  clashing: { reads: new Set(), calls: new Set() },
};

/**
 * The checker's `accessibleMembersOf`: a receiver's methods, getters and keyed indexes are kept as
 * an entry per module, spelling of its type and digits it was written with, since a tool asks again
 * at every access to it; only what the access and the variants decide is read afresh. The key is
 * the spelling, not the type's identity, as what is found reads through the receiver as written
 * (types/identity/type-keys/index.ts). The receiver is what the access's target produces, as a read
 * of the member looks it up (member-meaning.ts `membersOfAccess`): a constant of exact digits read
 * as a `Float` is a `Decimal` method's `self` too (§3.4).
 */
export function accessibleMembers(checker: CheckerContext): LookupQueries['accessibleMembersOf'] {
  const everyMembers = checker.entries.table({
    name: 'every member',
    compute: (
      _key: string,
      { module, receiver }: { readonly module: ModuleId; readonly receiver: TypedProducer },
    ) => everyMember(checker, module, receiver),
  });
  return (module, type, access, variants) => {
    if (stops(type)) {
      return noMembers;
    }
    const receiver = checker.producerOf(module, access?.target, type);
    const { methods, getters, keyed } = everyMembers.get(
      `${module}\0${checker.typeKeys.spelledKey(type)}\0${digitsKey(receiver.numeric)}`,
      { module, receiver },
    );
    const callable = (candidates: readonly Candidate[]) =>
      access === undefined ? candidates : callableThrough(checker, access, candidates);
    const fields =
      variants === undefined
        ? fieldMembersOf(checker, type)
        : fieldsSharedBy(checker, type, variants).map(({ member }) => member);
    const named = {
      fields: fields.filter((field) =>
        nameableField(checker, module, field, namedStorage(type, access?.target)),
      ),
      methods: uniqueFunctions(callable(methods.met)),
      getters: gettersOf(checker, receiver, callable(getters.met)),
      keys: keyed.flatMap((each) =>
        keyNamesOf(each).map((name) => ({
          name,
          declaration: each.candidate.declaration,
          type: keyedReadType(checker, each, name),
        })),
      ),
    };
    return {
      ...named,
      variants: (type.kind === 'nominal' ? checker.variantsOf(type) : undefined) ?? [],
      statics: staticsOf(checker, module, type),
      associatedTypes: associatedDeclarationsOn(checker, type),
      clashing: clashingNames(named),
    };
  };
}

/**
 * The names a read, or a call, through the value finds two meanings of among what it has, as a use
 * of each is judged (member-clashes.ts).
 */
function clashingNames({
  fields,
  methods,
  getters,
  keys,
}: Pick<TypeMembers, 'fields' | 'methods' | 'getters' | 'keys'>): TypeMembers['clashing'] {
  const namedIn = (members: readonly { readonly name: string }[]) =>
    new Set(members.map(({ name }) => name));
  const field = namedIn(fields);
  const method = namedIn(methods);
  const getter = namedIn(getters);
  const keyed = namedIn(keys);
  const kindsOf = (name: string): NameKinds => ({
    field: field.has(name),
    getter: getter.has(name),
    method: method.has(name),
    keyed: keyed.has(name),
  });
  const names = [...new Set([...field, ...method, ...getter, ...keyed])];
  return {
    reads: new Set(names.filter((name) => readClashOf(kindsOf(name)) !== undefined)),
    calls: new Set(names.filter((name) => callClashOf(kindsOf(name)) !== undefined)),
  };
}

/** The static functions a call through `type` may choose, seen from `module`. */
function staticsOf(
  checker: CheckerContext,
  module: ModuleId,
  type: Type,
): readonly FunctionDeclaration[] {
  return declarationsOf(staticCandidatesThrough(checker, module, type));
}

/** The digits a receiver was written with, as an entry's key: none for most. */
function digitsKey(numeric: NumericSource | undefined): string {
  if (numeric === undefined) {
    return '';
  }
  return numeric.kind === 'integer' ? `integer ${numeric.value}` : `fraction ${numeric.spelling}`;
}

/** Each getter of `candidates` once, giving what its call on `receiver` gives. */
function gettersOf(
  checker: CheckerContext,
  receiver: TypedProducer,
  candidates: readonly Candidate[],
): readonly ReadMember[] {
  return uniqueFunctions(candidates).map((candidate) => {
    const result = candidateSignature(checker, candidate).result();
    const taken = selfInference(checker, candidate, receiver);
    const read =
      taken === undefined
        ? result
        : substitute(result, taken.inference.substitution(), checker.typeRules);
    return {
      name: candidate.name,
      declaration: candidate.declaration,
      type: read,
    };
  });
}

/** The functions of `candidates`, each once. */
function declarationsOf(candidates: readonly Candidate[]): readonly FunctionDeclaration[] {
  return [...new Set(candidates.map(({ declaration }) => declaration))];
}

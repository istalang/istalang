/**
 * A trait's record (types/type/traits/trait-record.ts), resolved from its declaration, and what
 * readers ask of it: the requirements of a kind, a requirement's position, a getter's result for a
 * constraint. Kept once per trait (`CheckerContext.traitRecordOf`), the one reader of a trait's
 * members, so every rule walks one list.
 */

import { nameDeclaredBy } from '../../../syntax/declarations/associated-types.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { substitute } from '../parts/substitution.ts';
import { parameterType, type TraitBound, type Type } from '../type/index.ts';
import type { Trait } from '../type/traits/trait.ts';
import type {
  AssociatedRequirement,
  FunctionRequirement,
  GetterRequirement,
  TraitRecord,
  TraitRequirement,
} from '../type/traits/trait-record.ts';
import { constraintSubstitution } from './constraints/index.ts';

/** Each trait's record, kept once per trait among the checker's entries (`traitRecordOf`). */
export function traitRecordsOf(checker: CheckerContext): (trait: Trait) => TraitRecord {
  const records = checker.entries.table({
    name: 'trait records',
    compute: (trait: Trait) => resolveTraitRecord(checker, trait),
  });
  return (trait) => records.get(trait);
}

/**
 * What `trait` requires, in the one order: functions, getters, associated types. A converted trait
 * requires one getter per field, giving its parameter (types/type/traits/trait.ts).
 */
function resolveTraitRecord(
  checker: Pick<CheckerContext, 'resolveType' | 'resultOf' | 'moduleOf'>,
  trait: Trait,
): TraitRecord {
  if (trait.kind === 'ConvertedTrait') {
    return {
      requirements: trait.parameters.map(
        (parameter): GetterRequirement => ({
          kind: 'getter',
          name: parameter.field,
          result: parameterType(parameter),
          declaration: undefined,
        }),
      ),
    };
  }
  const functions = trait.members.flatMap((member): FunctionRequirement[] =>
    member.kind === 'FunctionDeclaration' && !member.isGetter
      ? [{ kind: 'function', name: member.name.text, declaration: member }]
      : [],
  );
  // A getter requirement has two spellings, `x: T` and `fn get x(self: Self) -> T`: one requirement.
  const getters = trait.members.flatMap((member): GetterRequirement[] => {
    const isGetter =
      member.kind === 'FieldDeclaration' ||
      (member.kind === 'FunctionDeclaration' && member.isGetter);
    if (!isGetter) {
      return [];
    }
    const result =
      member.kind === 'FieldDeclaration'
        ? checker.resolveType(checker.moduleOf(trait), member.type)
        : checker.resultOf(member);
    return [{ kind: 'getter', name: member.name.text, result, declaration: member }];
  });
  const associated = trait.members.flatMap((member): AssociatedRequirement[] =>
    member.kind === 'RequiredAssociatedType'
      ? [{ kind: 'associated', name: nameDeclaredBy(member).text, declaration: member }]
      : [],
  );
  return { requirements: [...functions, ...getters, ...associated] };
}

/** The functions `trait` requires, in its order: each at its witness's position (functions first). */
export function requiredFunctionsOf(
  checker: Pick<CheckerContext, 'traitRecordOf'>,
  trait: Trait,
): readonly FunctionDeclaration[] {
  return requirementsOf(checker.traitRecordOf(trait), 'function').map(
    ({ declaration }) => declaration,
  );
}

/** The requirements of `kind` in `record`, in its order. */
export function requirementsOf<Kind extends TraitRequirement['kind']>(
  record: TraitRecord,
  kind: Kind,
): readonly Extract<TraitRequirement, { readonly kind: Kind }>[] {
  return record.requirements.filter(
    (requirement): requirement is Extract<TraitRequirement, { readonly kind: Kind }> =>
      requirement.kind === kind,
  );
}

/**
 * The requirements a witness meets, functions then getters, each at its witness's position among a
 * constraint's (an associated type is met by the type's own, which no witness calls).
 */
export function witnessedRequirements(
  record: TraitRecord,
): readonly (FunctionRequirement | GetterRequirement)[] {
  return record.requirements.filter(
    (requirement): requirement is FunctionRequirement | GetterRequirement =>
      requirement.kind !== 'associated',
  );
}

/**
 * Where the requirement `name` of `kind` stands among `record`'s, which is where its witness stands
 * among a constraint's; -1 where `record` requires none.
 */
export function positionOf(
  record: TraitRecord,
  kind: TraitRequirement['kind'],
  name: string,
): number {
  return record.requirements.findIndex(
    (requirement) => requirement.kind === kind && requirement.name === name,
  );
}

/** The getter `name` `record` requires; undefined where it requires none. */
export function getterNamed(record: TraitRecord, name: string): GetterRequirement | undefined {
  return requirementsOf(record, 'getter').find((getter) => getter.name === name);
}

/** What `constraint` requires its getter `getter` to give, for the type `constrained`. */
export function getterResultFor(
  checker: Pick<CheckerContext, 'typeRules'>,
  constraint: TraitBound,
  getter: GetterRequirement,
  constrained: Type,
): Type {
  return substitute(
    getter.result,
    constraintSubstitution(constraint, constrained),
    checker.typeRules,
  );
}

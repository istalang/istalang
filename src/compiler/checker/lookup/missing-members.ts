/**
 * What an `implements` clause's type lacks, every requirement of it (§8.2), as the editor's
 * "Declare missing members" declares them (`MissingMembers`, ../surface/denotation.ts): read from the
 * clause as its check reads it (constructs/declarations/conditions/head-clauses/
 * implements-clauses.ts), the traits of each part in the order written, an extended trait's own
 * requirements before its parts', then the clause's shapes' fields.
 *
 * - Kept as an entry per declaration, as every query reading a clause or searching witnesses is:
 *   what the reading reports, and what a search notes, belong to it, and the answer is computed
 *   once per revision.
 * - A function or getter is one conformance's own meeting of it calls `missing`
 *   (`requirementMeeting`, ../resolution/conformance/witnesses/meetings.ts): no function declared
 *   for it, nor, for a getter, a field stored; never one it calls `unfit` (a witness giving the
 *   wrong result, an ambiguous or unconfined one, a field of another type), which the author mends
 *   where it stands. Every requirement is asked, at a site reporting nothing, within a search of
 *   its own: a probe. Each is listed once where two traits of the clause require it, and a getter
 *   not at all where the clause's shape asks a field of its name, which meets it (§8.2).
 * - A trait the compiler derives (derived-traits.ts) is met by its rule, so what that can't derive
 *   is `unfit`, never missing.
 * - A field is one the struct doesn't store, of an entry naming one type (`x: Int`,
 *   `x: exactly Int?`, `x: struct { … }`): an entry naming a condition (`x: Stringable`, `x: _`,
 *   `x: in Status`) names no type to declare.
 * - A missing associated type is no missing member, nor a function naming one (`-> Self.Key` of a
 *   type declaring no `Key`): no type is right for every bound.
 */

import type { ModuleId } from '../../program/module-ids.ts';
import type { NominalDeclaration } from '../../syntax/declarations/associated-types.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import { implementsClauseOf } from '../constructs/declarations/conditions/head-clauses/implements-clauses.ts';
import type { CheckerContext } from '../contexts/context.ts';
import { isFailure } from '../contexts/goals.ts';
import { silent, type UseSite, useSite } from '../contexts/use-site.ts';
import { signatureOf } from '../resolution/choosing/choice.ts';
import { requirementMeeting } from '../resolution/conformance/conformance.ts';
import { startSearch } from '../resolution/conformance/witnesses/witness-outcomes.ts';
import type { LookupQueries, MissingMembers } from '../surface/denotation.ts';
import { distributedOf } from '../types/conditions/reading/distributed.ts';
import { asksWitnesses, holdingTypeOf } from '../types/conditions/reading/guarantees.ts';
import { type Substitution, traitBoundOn } from '../types/parts/substitution.ts';
import { mentionsError } from '../types/parts/type-parts.ts';
import { traitBoundSubstitution } from '../types/traits/trait-bounds/index.ts';
import { getterResultFor, witnessedRequirements } from '../types/traits/trait-record.ts';
import type { Condition } from '../types/type/conditions/conditions.ts';
import type { NominalType, TraitBound, Type } from '../types/type/index.ts';

/** A requirement an `implements` clause's type lacks. */
type MissingMember = MissingMembers['members'][number];

/** A field a shape names one type for, which the struct lacks. */
type MissingField = Extract<MissingMember, { readonly kind: 'field' }>;

/** The checker's `missingMembersOf` (the banner). */
export function missingMembers(checker: CheckerContext): LookupQueries['missingMembersOf'] {
  const table = checker.entries.table({
    name: 'missing members',
    compute: (declaration: NominalDeclaration, module: ModuleId) =>
      missingMembersOf(checker, module, declaration),
  });
  return (module, declaration) => table.get(declaration, module);
}

/** What `declaration`'s `implements` clause asks that it lacks; undefined without a clause. */
function missingMembersOf(
  checker: CheckerContext,
  module: ModuleId,
  declaration: NominalDeclaration,
): MissingMembers | undefined {
  const clause = implementsClauseOf(checker, module, declaration);
  if (clause === undefined) {
    return undefined;
  }
  const { own, traits, shape } = clause;
  const stored = new Set(checker.fieldsOf(own)?.map((field) => field.name));
  const fields = (shape === undefined ? [] : distributedOf(shape.condition)).flatMap(
    (conjunction) =>
      (conjunction.shape?.entries ?? []).flatMap(
        ({ field, condition }): readonly MissingField[] => {
          const type = oneTypeOf(condition);
          return stored.has(field) || type === undefined
            ? []
            : [{ kind: 'field', name: field, type }];
        },
      ),
  );
  const fieldNames = new Set(fields.map(({ name }) => name));
  const requirements = traits.flatMap(({ condition, at }) => {
    const site = silent(useSite(checker, module, at));
    return distributedOf(condition).flatMap((conjunction) =>
      conjunction.traits.flatMap((bound) =>
        undeclaredRequirements(site, own, traitBoundOn(bound, own, checker.typeRules)),
      ),
    );
  });
  const getterMet = (member: MissingMember) =>
    member.kind === 'getter' && fieldNames.has(member.name);
  return {
    self: own,
    members: [...distinct(requirements).filter((member) => !getterMet(member)), ...fields],
  };
}

/**
 * The functions and getters `traitBound` requires that `type` has nothing declared to meet, each
 * met as conformance meets it (`requirementMeeting`), none stopping the rest.
 */
function undeclaredRequirements(
  site: UseSite,
  type: NominalType,
  traitBound: TraitBound,
): readonly MissingMember[] {
  const { checker } = site;
  const substitution = traitBoundSubstitution(traitBound, type);
  const meet = requirementMeeting({ site, type, traitBound }, startSearch());
  return witnessedRequirements(checker.traitRecordOf(traitBound.trait)).flatMap(
    (requirement): readonly MissingMember[] => {
      const met = meet(requirement);
      if (isFailure(met) || met.kind !== 'missing') {
        return [];
      }
      if (requirement.kind === 'getter') {
        const result = getterResultFor(checker, traitBound, requirement, type);
        return [{ kind: 'getter', name: requirement.name, result }];
      }
      const { declaration } = requirement;
      return namesWhatTypeLacks(checker, declaration, substitution)
        ? []
        : [{ kind: 'function', declaration, substitution }];
    },
  );
}

/**
 * Whether the function `declaration` requires, `substitution` applied, names what the type lacks
 * (an associated type it declares none of, `Self.Key`): no stub of it could be right.
 */
function namesWhatTypeLacks(
  checker: CheckerContext,
  declaration: FunctionDeclaration,
  substitution: Substitution,
): boolean {
  const { parameters, result } = signatureOf(checker, declaration, substitution);
  return [...parameters.map(({ type }) => type), result()].some(mentionsError);
}

/** `members`, each function and getter once, at its first place. */
function distinct(members: readonly MissingMember[]): readonly MissingMember[] {
  const seen = new Set<FunctionDeclaration | string>();
  return members.filter((member) => {
    const key = member.kind === 'function' ? member.declaration : member.name;
    const fresh = !seen.has(key);
    seen.add(key);
    return fresh;
  });
}

/**
 * The one type `condition` names, `within` or `exactly` alone (`Int`, `exactly Int?`,
 * `struct { … }`); undefined for one naming a trait, a shape, a member union or a type to infer.
 */
function oneTypeOf(condition: Condition): Type | undefined {
  const [only, ...others] = condition.alternatives;
  if (only === undefined || others.length > 0 || 'rest' in only) {
    return undefined;
  }
  const asksMore = only.memberOf !== undefined || asksWitnesses(only) || only.variables.length > 0;
  return asksMore ? undefined : holdingTypeOf(only);
}

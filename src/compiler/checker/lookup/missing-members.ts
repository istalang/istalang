/**
 * What an `implements` clause's type lacks, every requirement of it (§8.2), as the editor's
 * "Declare missing members" declares them (`MissingMember`, ../surface/denotation.ts): read from the
 * clause as its check reads it (constructs/declarations/conditions/head-clauses/
 * implements-clauses.ts), the traits of each part in the order written, an extended trait's own
 * requirements before its parts', then the clause's shapes' fields.
 *
 * - A function or getter is one the type has nothing declared to meet: no function declared for
 *   it, nor, for a getter, a field stored. A search reports those missing (`noFunction`,
 *   `noGetter`), never a witness giving the wrong result, an ambiguous one or an unconfined one,
 *   which the author mends where it stands. Each is found as a witness search finds it
 *   (../resolution/conformance/conformance.ts), at a site reporting nothing, within a search of its
 *   own: a probe. Each is listed once where two traits of the clause require it.
 * - A trait the compiler derives (derived-traits.ts) lacks what its rule says, which no declared
 *   function need mend, so it lacks nothing here.
 * - A field is one the struct doesn't store, of an entry naming one type (`x: Int`,
 *   `x: exactly Int?`, `x: struct { … }`): an entry naming a condition (`x: Stringable`, `x: _`,
 *   `x: in Status`) names no type to declare.
 * - A missing associated type is no missing member: no type is right for every bound.
 */

import type { ModuleId } from '../../program/module-ids.ts';
import type { AssociatingDeclaration } from '../../syntax/declarations/associated-types.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import { implementsClauseOf } from '../constructs/declarations/conditions/head-clauses/implements-clauses.ts';
import type { CheckerContext } from '../contexts/context.ts';
import { silent, type UseSite, useSite } from '../contexts/use-site.ts';
import { getterWitness, witnessOf } from '../resolution/conformance/conformance.ts';
import { derivationOf } from '../resolution/conformance/derived/derived-traits.ts';
import { startSearch } from '../resolution/conformance/witnesses/witness-outcomes.ts';
import type { MissingMember } from '../surface/denotation.ts';
import { distributedOf } from '../types/conditions/reading/distributed.ts';
import { traitBoundOn } from '../types/parts/substitution.ts';
import { fieldOf } from '../types/traits/fields/field-reads.ts';
import { traitBoundSubstitution } from '../types/traits/trait-bounds/index.ts';
import { getterResultFor, witnessedRequirements } from '../types/traits/trait-record.ts';
import type { Condition } from '../types/type/conditions/conditions.ts';
import type { TraitBound, Type } from '../types/type/index.ts';

/** What `declaration`'s `implements` clause asks that it lacks; none without a clause. */
export function missingMembersOf(
  checker: CheckerContext,
  module: ModuleId,
  declaration: AssociatingDeclaration,
): readonly MissingMember[] {
  const clause = implementsClauseOf(checker, module, declaration);
  if (clause === undefined) {
    return [];
  }
  const { own, traits, shape } = clause;
  const requirements = traits.flatMap(({ condition, at }) => {
    const site = silent(useSite(checker, module, at));
    return distributedOf(condition).flatMap((conjunction) =>
      conjunction.traits.flatMap((bound) =>
        undeclaredRequirements(site, own, traitBoundOn(bound, own, checker.typeRules)),
      ),
    );
  });
  const stored = new Set(checker.fieldsOf(own)?.map((field) => field.name));
  const fields = (shape === undefined ? [] : distributedOf(shape.condition)).flatMap(
    (conjunction) =>
      (conjunction.shape?.entries ?? []).flatMap(
        ({ field, condition }): readonly MissingMember[] => {
          const type = oneTypeOf(condition);
          return stored.has(field) || type === undefined
            ? []
            : [{ kind: 'field', name: field, type }];
        },
      ),
  );
  return [...distinct(requirements), ...fields];
}

/** The functions and getters `traitBound` requires that `type` has nothing declared to meet. */
function undeclaredRequirements(
  site: UseSite,
  type: Type,
  traitBound: TraitBound,
): readonly MissingMember[] {
  const { checker } = site;
  if (derivationOf(checker, traitBound.trait) !== undefined) {
    return [];
  }
  const search = startSearch();
  const substitution = traitBoundSubstitution(traitBound, type);
  return witnessedRequirements(checker.traitRecordOf(traitBound.trait)).flatMap(
    (requirement): readonly MissingMember[] => {
      if (requirement.kind === 'function') {
        const { declaration } = requirement;
        const found = witnessOf(site, type, { declaration, substitution }, search);
        return found.kind === 'none' ? [{ kind: 'function', declaration, substitution }] : [];
      }
      const { name } = requirement;
      const met =
        fieldOf(checker, type, name, traitBound) !== undefined ||
        getterWitness(site, type, { traitBound, getter: requirement }, search).kind !== 'none';
      return met
        ? []
        : [
            {
              kind: 'getter',
              name,
              result: getterResultFor(checker, traitBound, requirement, type),
            },
          ];
    },
  );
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
  const { within, exactly, memberOf, traits, shape, variables } = only;
  const relationsOnly =
    memberOf === undefined && traits.length === 0 && shape === undefined && variables.length === 0;
  return relationsOnly ? (exactly ?? within) : undefined;
}

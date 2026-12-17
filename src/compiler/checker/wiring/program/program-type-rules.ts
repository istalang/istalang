/**
 * The rules over types that need the program, as one checker gives them: normalizing types
 * (types/type/type-rules.ts: whether a type's values are an `any` type's, what an associated type,
 * a field's type, a struct's keys or a mapped struct type of a known type reduce to), and fitting a
 * value to a type (types/fitting/fit/index.ts), which adds conformance, the anonymous structs of
 * nominal structs and member parameters.
 *
 * Membership in an `any` type (`meets`) is the algebra's seam into conformance, whose answers are
 * kept in the algebra's own tables, registered here when the checker is built (`algebraTables`):
 * conformance may build the very union asking, so a question reached again while it is answered
 * takes "not yet", the member kept beside the `any` one, alike whichever was asked first.
 *
 * An associated type asked for with nothing under way is an entry too, keyed by its owner's spelled
 * key, so what expanding it reads is logged like any entry's reads and an edit changing it is seen.
 * One under way expands as its expansion stands (types/traits/conditions/known.ts), never kept.
 * Reached again while it expands, it is the error type, as an alias reached again is.
 *
 * The instantiation a type meets in an `any` trait bound's place, and those a type may meet, are
 * entries too, keyed by the type's spelling and the trait bound's or the trait's: fitting, dispatch
 * and reports ask the first, inference the second, at every conversion into an `any` type.
 */

import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import { withEmptied } from '../../../../foundation/structures/collections/stack.ts';
import { sameItems } from '../../../../foundation/structures/equality.ts';
import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { AliasDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import { fieldNodesUnder } from '../../../syntax/tree/traversal.ts';
import type { TypeCase } from '../../../syntax/types/type-matches.ts';
import { moduleOfBody } from '../../constructs/declarations/bodies/body-owners.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import {
  instantiationsOf,
  proposedInstantiations,
  searchMetInstantiation,
} from '../../resolution/conformance/met-instantiations/index.ts';
import { membership } from '../../resolution/conformance/trait-objects.ts';
import { goalKey } from '../../resolution/conformance/witnesses/witness-outcomes.ts';
import { TypeMatchReductions } from '../../resolution/type-matches/type-matches.ts';
import { differenceOf, unionOf } from '../../types/algebra/index.ts';
import { algebraTables } from '../../types/algebra/questions.ts';
import { alternativesOf, conditionOf } from '../../types/conditions/condition/index.ts';
import { spelledSorted } from '../../types/conditions/condition/keys.ts';
import { guaranteedBy, upperBoundOf } from '../../types/conditions/reading/guarantees.ts';
import { typesNamedBy } from '../../types/conditions/reading/named-types.ts';
import type { Fitting } from '../../types/fitting/fit/index.ts';
import {
  type MetInstantiation,
  type ProposedInstantiation,
  sameProposedInstantiation,
} from '../../types/fitting/met-instantiation.ts';
import { sameTraitBound } from '../../types/identity/identity.ts';
import { typeKeys } from '../../types/identity/type-keys/index.ts';
import { mentionsAnyVariable } from '../../types/inference/variables.ts';
import { awaitsInstantiation } from '../../types/parts/knowing.ts';
import { sameOptionalType } from '../../types/parts/spellings.ts';
import { substitute } from '../../types/parts/substitution.ts';
import { mentions, mentionsError } from '../../types/parts/type-parts.ts';
import { associatedTypeOf, type Expansion } from '../../types/traits/associated-types.ts';
import { knownBoundsOf, knownOf } from '../../types/traits/conditions/known.ts';
import { fieldTypeOf, keysOf } from '../../types/traits/fields/field-types.ts';
import { mappedTypeOf } from '../../types/traits/fields/mapped-fields.ts';
import { isKeyWithin, keyMembers } from '../../types/traits/fields/struct-keys.ts';
import { requirementType } from '../../types/traits/trait-bounds/index.ts';
import { traitsImply } from '../../types/traits/trait-implication.ts';
import { type MatchType, unfolded } from '../../types/type/computed-types.ts';
import type { Condition } from '../../types/type/conditions/conditions.ts';
import { nominalPartsOf, structuralProjection } from '../../types/type/fields/field-projections.ts';
import { functionType } from '../../types/type/functions/function-types.ts';
import { futuresOf } from '../../types/type/functions/futures.ts';
import type { TraitBound, Type, VariedDeclaration } from '../../types/type/index.ts';
import { literalType } from '../../types/type/literals.ts';
import { errorType, stringType } from '../../types/type/primitives.ts';
import { isTrait, type Trait } from '../../types/type/traits/trait.ts';
import { knownKeys, type TypeRules } from '../../types/type/type-rules.ts';
import type { Variance } from '../../types/type/variance-lattice.ts';
import { wellKnownBareType } from '../../types/type/well-known.ts';
import {
  type DerivedDeclaration,
  type HeldPart,
  varianceOf,
  variedParametersOf,
} from '../../types/variance/variance.ts';
import { declaredMembers } from '../../types/written/keys/declared-fields.ts';
import { caseTypesOf } from '../../types/written/matches/type-match.ts';

/** An associated type asked for: its owner and its name. */
interface Associated {
  readonly of: Type;
  readonly name: string;
}

/** A type and a trait bound whose trait's instantiation it meets in its place is sought. */
interface Sought {
  readonly found: Type;
  readonly traitBound: TraitBound;
}

/** A type, and a trait whose instantiations it may meet are proposed. */
interface Proposing {
  readonly type: Type;
  readonly trait: Trait;
}

/** The type rules and the fitting of `checker`'s program. */
interface ProgramTypeRules {
  readonly typeRules: TypeRules;
  readonly fitting: Fitting;
}

/** The rules of `checker`'s program, its answers kept in its entries. */
export function programTypeRules(
  checker: CheckerContext,
  layouts: { readonly nominalAsAnonymousStruct: Fitting['anonymousStructOf'] },
): ProgramTypeRules {
  const reductions = new TypeMatchReductions(checker);
  // The associated types being expanded: what is under way, the only state.
  const associating: Expansion[] = [];
  const associatedTypes: EntryTable<CheckerNote, string, Type | undefined, Associated> =
    checker.entries.table({
      name: 'associated types',
      compute: (_key, { of, name }: Associated) => associatedTypeOf(checker, of, name, associating),
      equal: sameOptionalType,
      cyclic: { standIn: () => errorType },
    });
  const futures = futuresOf(checker);
  const variances: EntryTable<CheckerNote, VariedDeclaration, readonly Variance[]> =
    checker.entries.table({
      name: 'variances',
      compute: (declaration) =>
        varianceOf(declaration, {
          partsOf: (held) => partsOf(checker, held),
          awaitedOf: futures.awaitedOf,
        }),
      equal: sameItems(),
    });
  const typeRules: TypeRules = {
    ...computedReductions(checker, (of, name) =>
      associating.length === 0 && reductions.isIdle()
        ? associatedTypes.get(`${typeKeys.spelledKey(of)}.${name}`, { of, name })
        : associatedTypeOf(checker, of, name, associating),
    ),
    mappedType: (parts, outer) => mappedTypeOf(checker, parts, outer),
    // A type `match` closes what its reduction reaches again into a recursive type (§4.6), so an
    // associated type expanded around it, reached inside, is no cycle of expansions.
    matchType: (declaration, typeArguments) =>
      withEmptied(associating, () => reductions.reduce(declaration, typeArguments)),
    isKeyOf: (key, of) => isKeyOf(checker, key, of),
    wellKnownBareType: (declaration) => wellKnownBareType(checker, declaration),
    awaitedOf: futures.awaitedOf,
    // Reached again while derived, through a union its own types build (a trait's `any` member),
    // a variance reads as invariant: what meeting exactly decides, as before it is known.
    varianceOf: (declaration) =>
      variances.running(declaration)
        ? variedParametersOf(declaration).map(() => 'invariant')
        : variances.get(declaration),
    ...algebraSeams(checker),
  };
  algebraTables(typeRules, (options) => checker.entries.table(options));
  const fitting: Fitting = {
    ...numericRules(checker),
    ...typeRules,
    ...instantiationsIn(checker),
    anonymousStructOf: structuralProjection((type, include) =>
      layouts.nominalAsAnonymousStruct(type, include),
    ),
    ...futures,
    packageOf: checker.inputs.packageOf,
  };
  return { typeRules, fitting };
}

function numericRules(checker: CheckerContext): Pick<Fitting, 'isDecimal' | 'decimalConstant'> {
  return {
    isDecimal: (type) =>
      type.entity.declaration.kind === 'ExternStructDeclaration' &&
      type.entity === checker.wellKnownEntity(wellKnown.decimal),
    decimalConstant: (coefficient, exponent) =>
      checker.inputs.stdLiterals().decimalConstant(coefficient, exponent),
  };
}

/**
 * What an associated type (by `associatedType`), a field's type and a struct's keys reduce to: each
 * the computed type itself while what it is computed from is a type not known yet, holding a call's
 * variables still to be found (`unsolved`), so the rule is never asked of it and an error type it
 * gives always means an error.
 */
function computedReductions(
  checker: CheckerContext,
  associatedType: TypeRules['associatedType'],
): Pick<TypeRules, 'associatedType' | 'fieldType' | 'keysOf'> {
  return {
    associatedType: (of, name) =>
      unsolved([of]) ? { kind: 'associated', of, name } : associatedType(of, name),
    fieldType: (of, key) =>
      unsolved([of, key]) ? { kind: 'field', of, key } : fieldTypeOf(checker, unfolded(of), key),
    keysOf: (of, without) =>
      unsolved([of]) ? { kind: 'keys', of, without } : keysOf(checker, unfolded(of), without),
  };
}

/**
 * Whether a computed type of `inputs` reduces only once they are found: one awaits its
 * instantiation (`awaitsInstantiation`: a type not known yet, or a meet, a difference or a computed
 * type over one) and holds a call's variables still to be found (types/inference/variables.ts), as
 * a signature checked against its trait bounds, opened with some of its parameters given, is, and
 * none holds a mistake. A known type holding them, `Array<T>`, reduces now: it has no keys whatever
 * `T` is.
 */
function unsolved(inputs: readonly Type[]): boolean {
  return (
    inputs.some((input) => awaitsInstantiation(input) && mentionsAnyVariable(input)) &&
    !inputs.some((input) => mentionsError(input))
  );
}

/** Whether `key` is one of the keys `of` is known to have (`knownKeys`). */
function isKeyOf(checker: CheckerContext, key: Type, of: Type): boolean {
  const keys = knownKeys(checker.typeRules.keysOf(of, []));
  return keys !== undefined && isKeyWithin(checker, key, keys);
}

/** What the algebra reads of `checker`'s declarations (types/type/type-rules.ts). */
function algebraSeams(
  checker: CheckerContext,
): Pick<
  TypeRules,
  'meets' | 'partsOf' | 'knownBoundsOf' | 'knownOf' | 'openBoundOf' | 'traitImplies'
> {
  return {
    meets: (type, target) => membership(checker, type, target),
    partsOf: (type) => nominalPartsOf(checker, type),
    knownBoundsOf: (type) => knownBoundsOf(checker, type),
    knownOf: (type) => knownOf(checker, type),
    openBoundOf: (type, read) => {
      const bounds = knownCasesOf(checker, type).flatMap(alternativesOf).map(read);
      return bounds.every((bound) => bound !== undefined)
        ? unionOf(bounds, checker.typeRules)
        : undefined;
    },
    traitImplies: (given, needed) => traitsImply(checker, given, needed),
  };
}

/**
 * What an open `type` is known by (`TypeRules.openBoundOf`): a field's entry for each key it may
 * name (proposal 21 design 1.2), a struct's keys within any `String` but the names taken apart
 * from them, such as a field loop's earlier passes' (§11.2); any other's bounds. Each alternative
 * of one is a case of its own, a value meeting one of them (proposal 22 Rule 3).
 */
function knownCasesOf(checker: CheckerContext, type: Type): readonly Condition[] {
  const rules = checker.typeRules;
  switch (type.kind) {
    case 'keys': {
      const names = unionOf(type.without.map(literalType), rules);
      return [conditionOf([{ within: differenceOf(stringType, names, rules) }], rules)];
    }
    case 'field':
      return keyMembers(checker, type.key).map((key) => knownOf(checker, { ...type, key }));
    case 'match':
      return matchCasesOf(checker, type);
    default:
      return [knownBoundsOf(checker, type)];
  }
}

/**
 * Whether the type case `node` of `alias`'s `match` gives a type naming `alias`, a use of its own,
 * read off the written case, as its type reduces some uses of it and not others.
 */
function namesItsAlias(checker: CheckerContext, alias: AliasDeclaration, node: TypeCase): boolean {
  const module = moduleOfBody(checker, alias);
  return fieldNodesUnder(node.type).some((each) => {
    const entity = each.kind === 'Identifier' ? checker.bindings.entityOf(module, each) : undefined;
    return entity !== undefined && 'declaration' in entity && entity.declaration === alias;
  });
}

/**
 * What an unreduced type `match` is known by (§4.6): a case each, within the type it gives, each
 * `infer` it binds at its bound, so the use fits the union of its cases' types. A case giving a use
 * of its own `match`, or naming an `infer` nothing bounds, is known by nothing, as the use itself is,
 * so the union is too.
 */
function matchCasesOf(checker: CheckerContext, use: MatchType): readonly Condition[] {
  const rules = checker.typeRules;
  const unknown = knownBoundsOf(checker, use);
  // Asked while a `match` resolves, the use may stand in its own cases: known by nothing.
  if (checker.typeMatches.resolving()) {
    return [unknown];
  }
  const form = checker.typeMatches.typeMatchOf(use.declaration);
  const types = caseTypesOf(checker, use);
  if (form === undefined || types.length === 0) {
    return [unknown];
  }
  return form.cases.map(({ pattern, node }, index) => {
    const type = types[index] ?? errorType;
    const bounds = new Map(
      alternativesOf(pattern).flatMap((alternative) =>
        guaranteedBy(conditionOf([alternative], rules)).variables.map(
          ({ variable, condition }) => [variable, upperBoundOf(condition)] as const,
        ),
      ),
    );
    const recursive = namesItsAlias(checker, use.declaration, node);
    const unbounded = [...bounds].some(
      ([key, bound]) => bound === undefined && mentions(type, key),
    );
    if (recursive || unbounded) {
      return unknown;
    }
    const atBounds = new Map(
      [...bounds].flatMap(([key, bound]) => (bound === undefined ? [] : [[key, bound] as const])),
    );
    return conditionOf(
      [{ within: substitute(type, atBounds, rules), traits: [], variables: [] }],
      rules,
    );
  });
}

/**
 * The answers of the one search for the instantiations a type meets (`Fitting.metInstantiation`,
 * `Fitting.proposedInstantiations`), kept in `checker`'s entries: fitting, dispatch and a misfit's
 * report ask the first at every conversion into an `any` type, inference the second at every one
 * it relates. A search for the instantiation met reached again while it runs is a cycle, which
 * meets nothing more, and one for those proposed proposes nothing more (their stand-ins).
 */
function instantiationsIn(
  checker: CheckerContext,
): Pick<Fitting, 'metInstantiation' | 'proposedInstantiations'> {
  const met: EntryTable<CheckerNote, string, MetInstantiation, Sought> = checker.entries.table({
    name: 'met instantiations',
    compute: (_key, { found, traitBound }: Sought) =>
      searchMetInstantiation(checker, found, traitBound),
    equal: sameMet,
    // A search reaching its own question again, relating through an `any` type of it, is a cycle,
    // which meets nothing more.
    cyclic: { standIn: () => ({ kind: 'none' }) },
  });
  const proposed: EntryTable<CheckerNote, string, readonly ProposedInstantiation[], Proposing> =
    checker.entries.table({
      name: 'proposed instantiations',
      compute: (_key, { type, trait }: Proposing) => instantiationsOf(checker, type, trait),
      equal: sameItems(sameProposedInstantiation),
      // Proposing reaches its own question again through a witness candidate relating into the
      // `any` type proposed for (a requirement on `any(Named)` itself), which proposes nothing
      // more.
      cyclic: { standIn: () => [] },
    });
  const { typeKeys: keys } = checker;
  return {
    metInstantiation: (found, traitBound) =>
      met.get(goalKey(keys, found, traitBound, spelledSorted), {
        found,
        traitBound,
      }),
    proposedInstantiations: (found, trait) =>
      proposedInstantiations(checker, found, (type) =>
        proposed.get(`${keys.spelledKey(type)} ${keys.identityOf(trait)}`, { type, trait }),
      ),
  };
}

/** Whether two answers of the search are one. */
function sameMet(first: MetInstantiation, second: MetInstantiation): boolean {
  switch (first.kind) {
    case 'met':
      return second.kind === 'met' && sameTraitBound(first.traitBound, second.traitBound);
    case 'several':
      return second.kind === 'several' && sameItems(sameTraitBound)(first.fitting, second.fitting);
    default:
      return second.kind === first.kind;
  }
}

/**
 * What `declaration`'s values hold (§8.1): a struct's fields, every variant's fields, the type an
 * alias names; a trait's requirements, each as the function type a call through `any` makes, its
 * receiver apart and exact, its required fields, which an `any` value gives (§8.3), and every type
 * its associated types' bounds name, exact.
 */
function partsOf(
  checker: Pick<
    CheckerContext,
    | 'declaredFieldsOf'
    | 'declaredVariantsOf'
    | 'aliasedType'
    | 'parametersOf'
    | 'resultOf'
    | 'resolveType'
    | 'moduleOf'
    | 'kindOf'
    | 'wellKnownType'
    | 'conditionOf'
    | 'traitRecordOf'
    | 'typeRules'
  >,
  declaration: DerivedDeclaration,
): readonly HeldPart[] {
  const given = (type: Type): HeldPart => ({ type, at: 'covariant' });
  if (declaration.kind === 'TypeAliasDeclaration') {
    return [given(checker.aliasedType(declaration))];
  }
  if (isTrait(declaration)) {
    return checker.traitRecordOf(declaration).requirements.flatMap((requirement): HeldPart[] => {
      switch (requirement.kind) {
        case 'function': {
          const type = requirementType(checker, requirement.declaration);
          // A static requirement has no receiver; object safety keeps it from any `any` type.
          const [receiver, ...taken] =
            requirement.declaration.owner === undefined ? type.parameters : [];
          return receiver === undefined
            ? [given(type)]
            : [
                given(functionType({ ...type, parameters: taken })),
                { type: receiver.type, at: 'invariant' },
              ];
        }
        case 'getter':
          return [given(requirement.result)];
        case 'associated':
          // A bound says what a witness's associated type is, which no variance of its own relates.
          return typesNamedBy(checker.conditionOf(requirement.declaration.binder)).map(
            (type): HeldPart => ({ type, at: 'invariant' }),
          );
        default: {
          const unhandled: never = requirement;
          return unhandled;
        }
      }
    });
  }
  return declaredMembers(checker, declaration).map((field) => given(field.type));
}

/**
 * A type `match` (§4.6), resolved: what an alias or associated type whose body is one matches, and
 * how a use of one is told from a use of any other alias.
 *
 * - The subject and each case's pattern resolve once, with the declaration's own parameters open,
 *   and a case's type resolves apart, so deciding which case matches never needs a case's type: a
 *   case's type may use the alias itself, which a use reduces only once the alias is chosen.
 * - Inside a type `match`, a use of a type `match` alias stays unreduced as written (`MatchType`):
 *   its arguments are known only once a use substitutes them, which then reduces it.
 * - An `infer` variable is a type parameter, keyed by its node like any other, with the constraints
 *   it must meet for its case to match.
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { AssociatedType } from '../../../../syntax/declarations/associated-types.ts';
import {
  type TypeBinder,
  type TypeParameters,
  typeParametersOf,
} from '../../../../syntax/declarations/binders.ts';
import type {
  AliasDeclaration,
  TypeAliasDeclaration,
} from '../../../../syntax/declarations/type-declarations.ts';
import type { SyntaxNode, SyntaxTree } from '../../../../syntax/tree/index.ts';
import { parentOf } from '../../../../syntax/tree/traversal.ts';
import type { TypeCase } from '../../../../syntax/types/type-matches.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { alternativesOf, conditionOf } from '../../conditions/condition/index.ts';
import { guaranteedBy, upperBoundOf } from '../../conditions/reading/guarantees.ts';
import { noSubstitution, type Substitution, substitute } from '../../parts/substitution.ts';
import { substitutionFor } from '../../parts/substitution-building.ts';
import { mentions, mentionsError } from '../../parts/type-parts.ts';
import type { DeclaredAliasUse } from '../../type/alias-uses.ts';
import type { MatchType } from '../../type/computed/computed-types.ts';
import type { Condition } from '../../type/conditions/conditions.ts';
import type { NominalEntity, NominalType, Type } from '../../type/index.ts';
import { errorType } from '../../type/primitives.ts';
import { typeChildren } from '../../type/type-children.ts';
import type { TypeRules } from '../../type/type-rules.ts';

/** A type `match`'s subject and cases, its declaration's parameters open. */
export interface TypeMatchForm {
  /**
   * What a use gives arguments for: the alias's own, or its declaration's for an associated type.
   */
  readonly parameters: TypeParameters;
  readonly subject: Type;
  /**
   * The parameter the subject is written as, if any: when a union distributes, it stands for the
   * member being matched inside a case (§4.6).
   */
  readonly subjectParameter: TypeBinder | undefined;
  readonly cases: readonly CaseForm[];
}

/**
 * A case: the condition its subject must meet, finding the `infer` variables its pattern writes
 * (`Condition.variables`), each meeting its own (§4.6).
 */
export interface CaseForm {
  readonly node: TypeCase;
  readonly pattern: Condition;
}

/**
 * What a checker answers of the type `match`es its aliases have
 * (constructs/declarations/bodies/index.ts).
 */
export interface TypeMatchQueries {
  /** The subject and cases of `alias`'s type `match`; undefined when its body is a type. */
  readonly typeMatchOf: (alias: AliasDeclaration) => TypeMatchForm | undefined;
  /** The type the case `node` of `alias`'s type `match` gives, its variables open. */
  readonly caseTypeOf: (alias: AliasDeclaration, node: TypeCase) => Type;
  /**
   * Whether `alias`'s reductions never end (§8.1), reaching itself with a type built from its own
   * parameters: reported once, at the alias.
   */
  readonly isEndless: (alias: AliasDeclaration) => boolean;
  /** The type `match` aliases the uses in `alias`'s cases' types reach, transitively. */
  readonly reachedFrom: (alias: AliasDeclaration) => ReadonlySet<AliasDeclaration>;
  /**
   * Whether some type `match` is resolving now, its subject and patterns or a case's type: the
   * entries' order-dependent `anyRunning` (entries/index.ts), over every match, as the ones
   * a use's cases reach are known only by reading them, which reaches the running one again.
   * Rejected: answering that reach by the table's stand-in, which every member of the cycle it
   * forms would then answer, losing the match itself (`Picks`/`Picked` in recursive-match-uses):
   * the stand-in is for a subject reaching its own match, a cycle no reading avoids; a probe of the
   * use's own alias alone, which a match resolving another's pattern still reaches through the
   * use's cases.
   */
  readonly resolving: () => boolean;
  /**
   * The unreduced use of `alias` given `typeArguments`: an associated type's carrying the type
   * that declares it, which it reads through (`matchUse`).
   */
  readonly useOf: (alias: AliasDeclaration, typeArguments: readonly Type[]) => MatchType;
}

/**
 * The unreduced use of `declaration`, whose body is a type `match`, with `typeArguments`: an
 * alias's, or an associated type's of `owner`, the type declaring it, which the use reads through
 * (`Bad<Int>.Data`, ../../text/type-text.ts); undefined only where that type names none.
 */
export function matchUse(
  declaration: TypeAliasDeclaration,
  typeArguments: readonly Type[],
): MatchType;
export function matchUse(
  declaration: AssociatedType,
  typeArguments: readonly Type[],
  owner: NominalEntity | undefined,
): MatchType;
export function matchUse(
  declaration: AliasDeclaration,
  typeArguments: readonly Type[],
  owner?: NominalEntity,
): MatchType {
  return { kind: 'match', declaration, arguments: typeArguments, owner };
}

/** Reads an alias at its written arguments. A bare generic alias keeps its own parameters open. */
export function aliasAtArguments(
  checker: Pick<CheckerContext, 'aliasedType' | 'typeRules'>,
  declaration: AliasDeclaration,
  use: DeclaredAliasUse | NominalType,
  body = checker.aliasedType(declaration),
): Type {
  const parameters =
    use.kind === 'alias' ? use.declaration.typeParameters : use.entity.declaration.typeParameters;
  const substitution =
    use.arguments.length === 0 ? noSubstitution : substitutionFor(parameters, use.arguments);
  return aliasInstance(declaration, body, substitution, checker.typeRules);
}

/**
 * The type `declaration` stands for, `aliased` with its parameters open, with `substitution`
 * giving them: a type `match` reduced for what they are given (§4.6), any other type substituted
 * (§5.2, §4.6).
 */
export function aliasInstance(
  declaration: AliasDeclaration,
  aliased: Type,
  substitution: Substitution,
  rules: TypeRules,
): Type {
  if (aliased.kind === 'match' && aliased.declaration === declaration) {
    const given = aliased.arguments.map((each) => substitute(each, substitution, rules));
    return rules.matchType(declaration, given);
  }
  return substitute(aliased, substitution, rules);
}

/**
 * The case of a type `match` whose type `node` stands in, with the alias its type `match` is the
 * body of (§4.6); else undefined.
 */
export function caseHolding(
  tree: SyntaxTree,
  node: SyntaxNode,
): { readonly node: TypeCase; readonly alias: AliasDeclaration } | undefined {
  let child = node;
  for (let parent = parentOf(tree, node); parent !== undefined; parent = parentOf(tree, parent)) {
    if (parent.kind === 'TypeCase') {
      const alias = parentOf(tree, parentOf(tree, parent) ?? parent);
      return child === parent.type &&
        (alias?.kind === 'TypeAliasDeclaration' || alias?.kind === 'AssociatedType')
        ? { node: parent, alias }
        : undefined;
    }
    child = parent;
  }
  return undefined;
}

/**
 * The type each case of `use`'s `match` gives, as `use`'s arguments instantiate it (§4.6), its
 * `infer` variables open; none for a `match` whose reductions never end.
 */
export function caseTypesOf(
  checker: Pick<CheckerContext, 'typeMatches' | 'typeRules'>,
  use: MatchType,
): readonly Type[] {
  const queries = checker.typeMatches;
  const form = queries.typeMatchOf(use.declaration);
  if (form === undefined || queries.isEndless(use.declaration)) {
    return [];
  }
  const substitution = substitutionFor(typeParametersOf(form.parameters), use.arguments);
  return form.cases.map(({ node }) =>
    substitute(queries.caseTypeOf(use.declaration, node), substitution, checker.typeRules),
  );
}

/**
 * What `use`, an unreduced type `match`, is known by (§4.6): a case each, within the type it gives,
 * each `infer` it binds at its bound, so the use fits the union of its cases' types. A case reaching
 * its own alias again, naming an `infer` nothing bounds, or typed in error (as a cycle's stand-in
 * is) is known by `unknown`, what the use is known by alone, and so is the union; so is a use asked
 * while a type `match` resolves (`resolving`), as before its cases' types are known.
 */
export function caseBoundsOf(
  checker: Pick<CheckerContext, 'typeMatches' | 'typeRules'>,
  use: MatchType,
  unknown: Condition,
): readonly Condition[] {
  const rules = checker.typeRules;
  const { declaration } = use;
  if (checker.typeMatches.resolving()) {
    return [unknown];
  }
  const form = checker.typeMatches.typeMatchOf(declaration);
  const types = caseTypesOf(checker, use);
  if (form === undefined || types.length === 0) {
    return [unknown];
  }
  // Read off the case as written, its uses unreduced: substituting reduces those it can.
  const reaching = (node: TypeCase) =>
    matchUsesIn(checker.typeMatches.caseTypeOf(declaration, node)).some(
      (each) =>
        each.declaration === declaration ||
        checker.typeMatches.reachedFrom(each.declaration).has(declaration),
    );
  return form.cases.map(({ pattern, node }, index) => {
    const type = types[index] ?? errorType;
    const bounds = new Map(
      alternativesOf(pattern).flatMap((alternative) =>
        guaranteedBy(conditionOf([alternative], rules)).variables.map(
          ({ variable, condition }) => [variable, upperBoundOf(condition)] as const,
        ),
      ),
    );
    const unbounded = [...bounds].some(
      ([key, bound]) => bound === undefined && mentions(type, key),
    );
    if (unbounded || mentionsError(type) || reaching(node)) {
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

/** Each type's type `match` uses (`matchUsesIn`). */
const mentionedMatchUses = new WeakMap<Type, readonly MatchType[]>();

/**
 * The uses of type `match` aliases `type` is or is built from, outermost first, a use's arguments
 * read too: what a case's type reaches (§4.6).
 */
export function matchUsesIn(type: Type): readonly MatchType[] {
  return memo(mentionedMatchUses, type, () => {
    const inner = typeChildren(type).flatMap(matchUsesIn);
    return type.kind === 'match' ? [type, ...inner] : inner;
  });
}

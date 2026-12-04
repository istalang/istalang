/**
 * Reducing a use of a type `match` (§4.6): the type of the first case matching its subject.
 *
 * - A union subject distributes: each member is matched on its own, the subject's parameter
 *   standing for it inside the case, and the cases' types join into a union; `Never`, no member,
 *   gives `Never`. A tuple is no union, so `match (D,):` matches a union whole.
 * - A use whose arguments hold types not known yet reduces only when its first case that could
 *   match matches whatever they become (../../types/traits/conditions/meets/): a subject that may
 *   itself become a union, a type parameter or a type computed from one, decides nothing, since it
 *   would distribute, and `Never`, no member, would give `Never` whatever the cases. Otherwise the
 *   use stays unreduced, opaque, and an instantiation reduces it.
 * - A member matching no case gives `Never`, as TypeScript's conditional types do, so a type
 *   `match` filters a union subject with no `case _: Never`, and a use whose members all match none
 *   is `Never`, which is no error where it is written: a value meeting it is, where it does (§4.6).
 *   The use's spelling, which the reduced type keeps, is what tells this `Never` apart, for a hint
 *   naming the alias (rules/annotations/hints/).
 * - A use whose matching runs past its budget (proposal 21, Rule 2) is the error type, carrying the
 *   use: the check of the instantiation reaching it reports it there, as too large
 *   (../../constructs/declarations/type-parameters/reduction-requirements.ts), so nothing else
 *   reports it again. So is one whose reduction reaches the use itself with no struct type holding
 *   it on the way (`case _: A<T>`, `case _: A<T> | Int`): it would be itself, as an alias can't be
 *   (§4.6).
 * - An alias reducing to itself with a type built from its own parameter never ends (§8.1); its
 *   declaration reports it (constructs/declarations/expansion/type-matches.ts), and its uses are
 *   the error type.
 * - Each reduction is an entry of the checker's, by the use's spelled key
 *   (types/identity/type-keys.ts): what it gives is spelled with the use's own arguments, so
 *   another spelling of the same type is another entry, and no use is answered with a type spelled
 *   at another's nodes. Which uses are under way or recursive is a matter of type identity, so
 *   those are kept by type key. One reaching a use whose reduction is under way repeats it: a
 *   recursive type, which a struct holds (§5.2). The uses on that cycle whose case gives a struct
 *   type are recursive: each closes, with every recursive use its finding reached, through the one
 *   constructor of recursive types (types/algebra/recursion/closing.ts), their bodies reduced with
 *   each such use an unreduced placeholder, so a recursive type `match` use and a recursive alias
 *   with its structure are one type (§4.6). One whose values would hold themselves names no type:
 *   the error type, carrying why (types/properties/finiteness.ts).
 * - Whether a use is recursive, or would be itself with no struct type on its cycle, is an entry
 *   too, found before it is reduced by reducing it once in a scope of its own and keeping nothing
 *   but those verdicts (`#recursionOf`): it depends on the use alone, never on what was reduced
 *   before it, so each use on such a cycle is recursive whichever was asked first, and every
 *   reduction reading it records that, so a later revision takes over no verdict its program no
 *   longer gives. What is under way is the only state beside the entries, and it lasts as long as
 *   the reduction it describes; a reduction inside a finding or a closing is kept by neither, since
 *   it holds their placeholders.
 */

import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import { withPushed } from '../../../../foundation/structures/stack.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { AliasDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import type { FieldsNode } from '../../../syntax/types/conditions.ts';
import { unparenthesizedType } from '../../../syntax/types/readings.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import { searchSite } from '../../contexts/use-site.ts';
import { recursiveOf } from '../../types/algebra/recursion/index.ts';
import { conditionTypesMapped } from '../../types/conditions/condition/index.ts';
import { admitsUnion } from '../../types/conditions/reading/guarantees.ts';
import { typeKeys } from '../../types/identity/type-keys.ts';
import { awaitsInstantiation } from '../../types/parts/knowing.ts';
import { unaliased } from '../../types/parts/spellings.ts';
import { type Substitution, substitute, substitutionFor } from '../../types/parts/substitution.ts';
import { errorIn, mapChildren } from '../../types/parts/type-parts.ts';
import { selfHoldingField } from '../../types/properties/finiteness.ts';
import { type Met, meets } from '../../types/traits/conditions/meets/index.ts';
import type { RecursiveLabel } from '../../types/type/alias-uses.ts';
import { budgetAnswer, type NotYet, pendingAnswer } from '../../types/type/answers.ts';
import { type MatchType, unfoldRecursive } from '../../types/type/computed-types.ts';
import type { Condition } from '../../types/type/conditions.ts';
import { nominalType, standingTypeParameterOf, type Type } from '../../types/type/index.ts';
import { baseOf } from '../../types/type/literals.ts';
import { errorType, isPrimitive, neverType } from '../../types/type/primitives.ts';
import { writtenUnion } from '../../types/written/keys/literal-key.ts';
import type { CaseForm, TypeMatchForm } from '../../types/written/matches/type-match.ts';
import { silentAsking } from '../conformance/conformance.ts';

/** A use of a type `match` alias, by its declaration and arguments. */
interface MatchUse {
  readonly declaration: AliasDeclaration;
  readonly typeArguments: readonly Type[];
}

/**
 * What reducing one member of a subject found: the type of the case it matched, none it matched,
 * or none until its types are known.
 */
type MemberReduction =
  | { readonly kind: 'reduced'; readonly type: Type }
  | { readonly kind: 'unmatched' }
  | NotYet;

/** How deep reductions may nest before one is taken as endless, which declarations report. */
const deepestReduction = 256;

/**
 * What reducing a use found of one reached again while its reduction was under way (the banner):
 * `use` is recursive, its case writing `origin`; or no struct type holds it on its way back, so it
 * would be itself, no type.
 */
type RecursionVerdict =
  | { readonly kind: 'recursive'; readonly origin: FieldsNode; readonly use: MatchUse }
  | { readonly kind: 'itself' };

/** The verdicts finding a use's recursion reached, by type key. */
type Recursion = ReadonlyMap<string, RecursionVerdict>;

/**
 * Reductions under way: the uses being reduced, in order, by type key; while finding which uses are
 * recursive, what was found so far, kept nowhere else (`#recursionOf`); and while closing recursive
 * uses, the index of each among the bodies closing (`#closed`).
 */
interface Reducing {
  readonly underWay: Map<string, MatchUse>;
  readonly found?: Map<string, RecursionVerdict> | undefined;
  readonly closing?: ReadonlyMap<string, number> | undefined;
}

export class TypeMatchReductions {
  readonly #checker: CheckerContext;
  readonly #reductions: EntryTable<CheckerNote, string, Type, MatchUse>;
  readonly #closings: EntryTable<CheckerNote, string, Type, MatchUse>;
  readonly #recursion: EntryTable<CheckerNote, string, Recursion, MatchUse>;
  /**
   * The reductions under way, innermost last: a finding or a closing reduces in a scope of its own.
   */
  readonly #scopes: Reducing[] = [{ underWay: new Map() }];

  constructor(checker: CheckerContext) {
    this.#checker = checker;
    this.#reductions = checker.entries.table({
      name: 'type match reductions',
      compute: (_key, use: MatchUse) => this.#reduced(use),
    });
    this.#closings = checker.entries.table({
      name: 'recursive type match closings',
      compute: (_key, use: MatchUse) => this.#closed(use),
    });
    this.#recursion = checker.entries.table({
      name: 'type match recursion',
      compute: (key, use: MatchUse) => this.#recursionOf(key, use),
      equal: sameRecursion,
    });
  }

  /**
   * The unreduced use of `declaration` with `typeArguments` (types/written/matches/type-match.ts
   * `matchUse`).
   */
  #useOf(declaration: AliasDeclaration, typeArguments: readonly Type[]): MatchType {
    return this.#checker.typeMatches.useOf(declaration, typeArguments);
  }

  /** The use of `declaration` with `typeArguments`, reduced as far as they allow (the banner). */
  reduce(declaration: AliasDeclaration, typeArguments: readonly Type[]): Type {
    const failed = typeArguments.map(errorIn).find((each) => each !== undefined);
    if (failed !== undefined) {
      return failed;
    }
    const use = { declaration, typeArguments };
    const key = typeKeys.typeKey(this.#useOf(declaration, typeArguments));
    const scope = this.#scope();
    if (scope.closing?.has(key) === true) {
      return this.#useOf(declaration, typeArguments);
    }
    if (scope.underWay.has(key)) {
      return this.#reachedAgain(scope, key, use);
    }
    if (scope.underWay.size >= deepestReduction) {
      return errorType;
    }
    const { found } = scope;
    const verdict = (found ?? this.#recursion.get(key, use)).get(key);
    const kept = scope === this.#scopes[0];
    if (verdict?.kind === 'itself') {
      return unreducedUse(use, 'itself');
    }
    if (verdict !== undefined) {
      // Finding verdicts needs none of the types a recursive use closes to.
      if (found !== undefined) {
        return this.#useOf(declaration, typeArguments);
      }
      const spelled = typeKeys.spelledKey(this.#useOf(declaration, typeArguments));
      return kept ? this.#closings.get(spelled, use) : this.#closed(use);
    }
    const spelled = typeKeys.spelledKey(this.#useOf(declaration, typeArguments));
    return reducingWith(scope, key, use, () =>
      kept ? this.#reductions.get(spelled, use) : this.#reduced(use),
    );
  }

  /**
   * The type the recursive `use` closes to (the banner): every recursive use its finding reached
   * closes with it, each body reduced in a scope where reaching one of them gives its unreduced
   * use, the placeholder closing replaces; the error type, carrying why, for one whose values would
   * hold themselves.
   */
  #closed(use: MatchUse): Type {
    const key = typeKeys.typeKey(this.#useOf(use.declaration, use.typeArguments));
    const group = [...this.#recursion.get(key, use)].flatMap(([each, verdict]) =>
      verdict.kind === 'recursive' ? [[each, verdict.use] as const] : [],
    );
    const closing = new Map(group.map(([each], index) => [each, index] as const));
    const scope: Reducing = { underWay: new Map(), closing };
    const bodies = withPushed(this.#scopes, scope, () =>
      group.map(([each, eachUse]) =>
        reducingWith(scope, each, eachUse, () => this.#reduced(eachUse)),
      ),
    );
    const closed = recursiveOf({
      bodies,
      placeholderOf: (type) =>
        type.kind === 'match' ? closing.get(typeKeys.typeKey(type)) : undefined,
      labels: group.map(([, { declaration, typeArguments }]) =>
        labelOf(this.#useOf(declaration, typeArguments)),
      ),
      rules: this.#checker.typeRules,
    })[closing.get(key) ?? -1];
    if (closed === undefined) {
      return unreachable('A recursive use closed to nothing.');
    }
    if (closed.kind !== 'recursive') {
      return closed;
    }
    const body = unfoldRecursive(closed);
    const fields = body.kind === 'anonymous' ? body.fields : [];
    const holding = selfHoldingField(this.#checker, fields, closed);
    return holding === undefined ? closed : holdingItself(use, holding.name);
  }

  /** The reductions under way now. */
  /** Whether no reduction is under way, so a use reduces as it would asked on its own. */
  isIdle(): boolean {
    const [outermost, ...inner] = this.#scopes;
    return inner.length === 0 && outermost?.underWay.size === 0;
  }

  #scope(): Reducing {
    return this.#scopes.at(-1) ?? unreachable('No scope holds the reductions under way.');
  }

  /**
   * Which uses stand for themselves (the banner), found by reducing `use` once in a scope of its
   * own, keeping nothing else.
   */
  #recursionOf(key: string, use: MatchUse): Recursion {
    const found = new Map<string, RecursionVerdict>();
    const scope: Reducing = { underWay: new Map(), found };
    withPushed(this.#scopes, scope, () => reducingWith(scope, key, use, () => this.#reduced(use)));
    return found;
  }

  /**
   * A use reached while its own reduction is under way, which only finding a use's recursion meets
   * (normal reductions read each use's verdict first, so they never come back to one): each use on
   * that cycle whose case writes a struct type is recursive from now on; when none does, no struct
   * type holds any of them on its way back, so each would be itself, no type (§4.6). Each verdict
   * depends on its use alone, so whichever use was entered first, every one is found alike.
   */
  #reachedAgain(scope: Reducing, key: string, use: MatchUse): Type {
    const { underWay, found } = scope;
    if (found === undefined) {
      return unreachable('A reduction came back to a use whose verdict said it never would.');
    }
    const cycle = [...underWay].slice([...underWay.keys()].indexOf(key));
    const origins = cycle.map(
      ([each, eachUse]) => [each, eachUse, this.#structCaseOf(eachUse)] as const,
    );
    const guarded = origins.some(([, , origin]) => origin !== undefined);
    for (const [each, eachUse, origin] of origins) {
      if (origin !== undefined) {
        found.set(each, { kind: 'recursive', origin, use: eachUse });
      } else if (!guarded) {
        found.set(each, { kind: 'itself' });
      }
    }
    return found.get(key)?.kind === 'recursive'
      ? this.#useOf(use.declaration, use.typeArguments)
      : unreducedUse(use, 'itself');
  }

  /** The struct type the case `use` picks writes, when it writes one and no union distributes. */
  #structCaseOf({ declaration, typeArguments }: MatchUse): FieldsNode | undefined {
    const checker = this.#checker;
    const form = checker.typeMatches.typeMatchOf(declaration);
    if (form === undefined) {
      return undefined;
    }
    const substitution = substitutionFor(form.parameters, typeArguments);
    const subject = instantiated(checker, form.subject, substitution);
    const picked = form.cases.find(
      (each) =>
        caseMet(checker, subject, instantiatedCasePattern(checker, each, substitution)).kind ===
        'yes',
    );
    const written = picked === undefined ? undefined : unparenthesizedType(picked.node.type);
    return subject.kind !== 'union' && written?.kind === 'Fields' ? written : undefined;
  }

  #reduced({ declaration, typeArguments }: MatchUse): Type {
    const checker = this.#checker;
    const form = checker.typeMatches.typeMatchOf(declaration);
    if (form === undefined) {
      return errorType;
    }
    const substitution = substitutionFor(form.parameters, typeArguments);
    const subject = instantiated(checker, form.subject, substitution);
    if (subject.kind === 'error') {
      return errorType;
    }
    if (isPrimitive(subject, 'Never')) {
      return neverType;
    }
    const members = subject.kind === 'union' ? subject.members : [subject];
    const reduced: Type[] = [];
    for (const member of members) {
      const each = this.#memberReduced(declaration, form, substitution, member);
      // Kept open: a not yet leaves the use unreduced, saying why, rather than deciding it now.
      if (each === budgetAnswer) {
        return unreducedUse({ declaration, typeArguments }, 'budget');
      }
      if (each.kind === 'notYet') {
        return this.#useOf(declaration, typeArguments);
      }
      reduced.push(each.kind === 'unmatched' ? neverType : each.type);
    }
    return writtenUnion(reduced, checker.typeRules);
  }

  /** The type the first case matching `member` gives, or why there is none (the banner). */
  #memberReduced(
    declaration: AliasDeclaration,
    form: TypeMatchForm,
    substitution: Substitution,
    member: Type,
  ): MemberReduction {
    const checker = this.#checker;
    if (awaitsInstantiation(member) && mayBecomeUnion(checker, member)) {
      return pendingAnswer;
    }
    if (checker.typeMatches.isEndless(declaration)) {
      return { kind: 'reduced', type: errorType };
    }
    const inCase = new Map(substitution);
    if (form.subjectParameter !== undefined) {
      inCase.set(form.subjectParameter, member);
    }
    for (const each of form.cases) {
      const met = caseMet(checker, member, instantiatedCasePattern(checker, each, substitution));
      // Kept open: a not yet is returned, for the use to stay unreduced until it is decided.
      if (met.kind === 'notYet') {
        return met;
      }
      if (met.kind === 'yes') {
        const caseType = checker.typeMatches.caseTypeOf(declaration, each.node);
        const type = instantiated(checker, caseType, new Map([...inCase, ...met.bound]));
        return { kind: 'reduced', type };
      }
    }
    return { kind: 'unmatched' };
  }
}

/** What `reduce` gives, with `use` under way in `scope` meanwhile. */
function reducingWith(scope: Reducing, key: string, use: MatchUse, reduce: () => Type): Type {
  scope.underWay.set(key, use);
  try {
    return reduce();
  } finally {
    scope.underWay.delete(key);
  }
}

/**
 * Whether two findings reached the same uses with the same verdicts, each writing one struct type.
 */
function sameRecursion(first: Recursion, second: Recursion): boolean {
  return (
    first.size === second.size &&
    [...first].every(([key, verdict]) => {
      const other = second.get(key);
      return (
        other?.kind === verdict.kind &&
        (verdict.kind === 'itself' ||
          (other.kind === 'recursive' && other.origin === verdict.origin))
      );
    })
  );
}

/** The error type carrying `use`, which names no type for `cause`. */
function unreducedUse({ declaration, typeArguments }: MatchUse, cause: 'itself' | 'budget'): Type {
  return { kind: 'error', unreduced: { use: { declaration, arguments: typeArguments }, cause } };
}

/**
 * The error type carrying the recursive `use`, whose values would hold themselves through `field`.
 */
function holdingItself({ declaration, typeArguments }: MatchUse, field: string): Type {
  const use = { declaration, arguments: typeArguments };
  return { kind: 'error', unreduced: { use, cause: 'holdsItself', field } };
}

/**
 * Whether `subject`, matched whole, meets a case's `pattern` (§4.6): a literal or a difference by
 * the type it refines too (its base, its left side), once it doesn't itself. Inside another type it
 * is a part of a different type: `Box<"a">` is no `Box<String>`.
 */
function caseMet(checker: CheckerContext, subject: Type, pattern: Condition): Met {
  const met = meets(checker, subject, pattern, silentAsking(searchSite(checker)));
  const refined = refinedOf(unaliased(subject));
  // Kept open: a yes or a not yet is returned as it is, only a no is asked of the refined type.
  return met.kind !== 'no' || refined === undefined
    ? met
    : meets(checker, refined, pattern, silentAsking(searchSite(checker)));
}

/**
 * The type `type` refines, matched whole: a literal's base, a difference's left side; none for any
 * other type, a meet's value being a value of every part, not of one it refines.
 */
function refinedOf(type: Type): Type | undefined {
  switch (type.kind) {
    case 'literal':
      return baseOf(type);
    case 'difference':
      return type.of;
    default:
      return undefined;
  }
}

/**
 * A case's pattern with its declaration's parameters given their arguments, each type in it
 * rebuilt as `instantiated` does.
 */
function instantiatedCasePattern(
  checker: CheckerContext,
  { pattern }: CaseForm,
  substitution: Substitution,
): Condition {
  return conditionTypesMapped(
    pattern,
    (type) => instantiated(checker, type, substitution),
    checker.typeRules,
  );
}

/**
 * `type` with `substitution` applied, every use of a type `match` in it reduced as far as it
 * allows: a case's type and patterns resolve with the uses in them unreduced
 * (types/written/matches/type-match.ts), so with nothing to substitute it is still built again by
 * the rules at every level, each computed type reduced as far as its parts allow.
 */
function instantiated(checker: CheckerContext, type: Type, substitution: Substitution): Type {
  const rules = checker.typeRules;
  const rebuilt = (part: Type): Type => mapChildren(part, rebuilt, rules);
  return substitution.size === 0 ? rebuilt(type) : substitute(type, substitution, rules);
}

/**
 * Whether `type`, not known yet, may become a union, which would distribute (§4.6): any type
 * parameter or computed type may, but one member of a union (`K in U`, a mapped key), a pack, and a
 * type its condition makes one member or a struct (`admitsUnion`).
 */
function mayBecomeUnion(checker: CheckerContext, type: Type): boolean {
  if (type.kind === 'mapped') {
    return false;
  }
  if (type.kind !== 'parameter' && type.kind !== 'variable') {
    return true;
  }
  const declaration = standingTypeParameterOf(type);
  if (type.memberOf !== undefined || declaration === undefined) {
    return type.memberOf === undefined;
  }
  return !declaration.isPack && admitsUnion(checker.conditionOf(declaration));
}

/**
 * How the use `use` reads as a recursive type's label: its alias, or its owner's associated type.
 */
function labelOf(use: MatchType): RecursiveLabel | undefined {
  const { declaration, arguments: typeArguments, owner } = use;
  if (declaration.kind === 'TypeAliasDeclaration') {
    return { kind: 'alias', declaration, arguments: typeArguments };
  }
  return owner === undefined
    ? undefined
    : { kind: 'associated', of: nominalType(owner, typeArguments), name: declaration.name.text };
}

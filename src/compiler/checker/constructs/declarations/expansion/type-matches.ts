/**
 * Type `match` aliases whose reductions would never end (§8.1, §4.6): `type W<T> = match T:` with
 * `case _: W<Array<T>>` reduces `W<Int>` to `W<Array<Int>>`, and so on without end.
 *
 * The expansion graph (edges.ts) takes its edges from cases' types here, as it
 * takes a generic type's from its fields (types.ts): each use of a type `match` alias in a
 * case's type gives that alias's parameters arguments built from the declaring alias's own. An
 * argument is measured against the subject its case matched:
 * - an `infer` variable is a part of the subject, so it counts as the parameters the part of the
 *   subject it was bound in is built from (a tuple subject's element, or the whole subject);
 * - an argument rebuilding what the case's pattern matched (`Node<T>` from `case Node<infer T>`)
 *   is that subject again, so `Data<Node<T>>` is a finite recursion, not a bigger argument;
 * - a part of a parameter (`D[F]`, `D.Data`, `keyof(D)`) counts as the whole of it.
 * None of these is bigger than what it is taken from; anything built around one is. A case's type
 * resolves with the uses in it left unreduced (types/written/matches/type-match.ts), so the graph
 * is read without reducing anything.
 *
 * The verdict is like any judged by the expansion graph: by the uses written, whichever case a
 * subject would pick, as a generic function calling itself is judged by its calls.
 */

import {
  sameItems,
  sameMembers,
  sameProperties,
} from '../../../../../foundation/structures/equality.ts';
import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import { typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import type { AliasDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { variablesOf } from '../../../types/conditions/condition/index.ts';
import { guaranteedBy, holdingTypeOf } from '../../../types/conditions/reading/guarantees.ts';
import { sameNormalForm } from '../../../types/identity/identity.ts';
import { mentions, openKeysIn } from '../../../types/parts/type-parts.ts';
import type { Condition } from '../../../types/type/conditions/conditions.ts';
import type { OpenKey, Type } from '../../../types/type/index.ts';
import { typeChildren } from '../../../types/type/type-children.ts';
import type { TypeMatchQueries } from '../../../types/written/matches/type-match.ts';
import { type ArgumentEdge, endlessEdgesFrom } from './edges.ts';

interface ReductionEdge extends ArgumentEdge {
  readonly declaration: AliasDeclaration;
  /** The type `match` alias the use reduces next, whose own cases the graph follows. */
  readonly reached: AliasDeclaration;
}

type ExpansionSeams = Pick<CheckerContext, 'entries' | 'report'>;

export class TypeMatchExpansion {
  readonly #edges: EntryTable<CheckerNote, AliasDeclaration, readonly ReductionEdge[]>;
  readonly #endless: EntryTable<CheckerNote, AliasDeclaration, boolean>;
  readonly #reached: EntryTable<CheckerNote, AliasDeclaration, ReadonlySet<AliasDeclaration>>;

  constructor(
    checker: ExpansionSeams,
    matches: Pick<TypeMatchQueries, 'typeMatchOf' | 'caseTypeOf'>,
    moduleOf: (alias: AliasDeclaration) => ModuleId,
  ) {
    this.#edges = checker.entries.table({
      name: 'type match edges',
      compute: (alias) => reductionEdges(matches, alias),
      equal: sameItems(sameProperties),
    });
    this.#reached = checker.entries.table({
      name: 'type match reaches',
      compute: (alias) => reachedAliases(matches, alias),
      equal: sameMembers,
    });
    this.#endless = checker.entries.table({
      name: 'endless type matches',
      // A case's type may reduce a use of the alias its graph is being read from, which takes the
      // alias as ending; a use never ending is still cut short
      // (resolution/type-matches/type-matches.ts).
      cyclic: { standIn: () => false },
      compute: (alias) => {
        const endless = endlessEdgesFrom(
          [alias],
          (each) => this.#edges.get(each),
          (edge) => edge.reached,
        ).some((edge) => edge.declaration === alias);
        if (endless) {
          checker.report(
            moduleOf(alias),
            checkerDiagnostics.endlessTypeMatch(alias.name.span, alias.name.text),
          );
        }
        return endless;
      },
    });
  }

  /** The type `match` aliases the uses in `alias`'s cases' types reach, transitively. */
  reachedFrom(alias: AliasDeclaration): ReadonlySet<AliasDeclaration> {
    return this.#reached.get(alias);
  }

  /** Whether `alias`'s reductions never end, reported once at it. */
  isEndless(alias: AliasDeclaration): boolean {
    return this.#endless.get(alias);
  }
}

/**
 * The aliases the uses in `from`'s cases' types reach, and those theirs reach, read in one walk
 * rather than through each reached alias's own entry, so a cycle of aliases is a set, not a cycle
 * of entries.
 */
function reachedAliases(
  matches: Pick<TypeMatchQueries, 'typeMatchOf' | 'caseTypeOf'>,
  from: AliasDeclaration,
): ReadonlySet<AliasDeclaration> {
  const reached = new Set<AliasDeclaration>();
  const pending = [from];
  for (let alias = pending.pop(); alias !== undefined; alias = pending.pop()) {
    for (const { declaration } of casesUsesOf(matches, alias)) {
      if (!reached.has(declaration)) {
        reached.add(declaration);
        pending.push(declaration);
      }
    }
  }
  return reached;
}

/** The uses of type `match` aliases in `alias`'s cases' types. */
function casesUsesOf(
  matches: Pick<TypeMatchQueries, 'typeMatchOf' | 'caseTypeOf'>,
  alias: AliasDeclaration,
): readonly Extract<Type, { readonly kind: 'match' }>[] {
  const form = matches.typeMatchOf(alias);
  return form === undefined
    ? []
    : form.cases.flatMap(({ node }) => usesIn(matches.caseTypeOf(alias, node)));
}

/** The edges the uses in `alias`'s cases' types make (the banner). */
function reductionEdges(
  matches: Pick<TypeMatchQueries, 'typeMatchOf' | 'caseTypeOf'>,
  alias: AliasDeclaration,
): readonly ReductionEdge[] {
  const form = matches.typeMatchOf(alias);
  if (form === undefined) {
    return [];
  }
  const own = new Set<OpenKey>(typeParametersOf(form.parameters));
  return form.cases.flatMap(({ node, pattern }) => {
    const reading = caseReading(own, form.subject, pattern);
    return usesIn(matches.caseTypeOf(alias, node)).flatMap((use) => {
      const reached = use.declaration;
      const parameters = typeParametersOf(matches.typeMatchOf(reached)?.parameters ?? []);
      return parameters.flatMap((to, index) => {
        const argument = use.arguments[index];
        return argument === undefined
          ? []
          : partsOf(argument, reading, true).map(({ from, whole }) => ({
              from,
              to,
              expanding: !whole,
              declaration: alias,
              reached,
            }));
      });
    });
  });
}

/**
 * What a case's pattern matched of the subject: the parts it rebuilds, and its variables' sources.
 */
interface CaseReading {
  readonly own: ReadonlySet<OpenKey>;
  /**
   * Each type the pattern matched, the whole of it or a tuple subject's element, with that subject.
   */
  readonly rebuilt: readonly Matched[];
  /**
   * The declaring alias's parameters the part of the subject an `infer` variable was bound in is
   * built from.
   */
  readonly sources: ReadonlyMap<OpenKey, readonly TypeBinder[]>;
}

interface Matched {
  readonly pattern: Type;
  readonly subject: Type;
}

/** A type parameter an argument is built from, and whether the argument is no bigger than it. */
interface ArgumentPart {
  readonly from: TypeBinder;
  readonly whole: boolean;
}

function caseReading(own: ReadonlySet<OpenKey>, subject: Type, pattern: Condition): CaseReading {
  // `within` binds its variables by form as `exactly` does (resolution/meets/relations.ts).
  const written = holdingTypeOf(guaranteedBy(pattern));
  const rebuilt = written === undefined ? [] : matchedParts(written, subject);
  const ownIn = (type: Type) =>
    openKeysIn(type).filter((each): each is TypeBinder => own.has(each));
  const sources = new Map<OpenKey, readonly TypeBinder[]>(
    variablesOf(pattern).map(({ variable: parameter }) => {
      const innermost = rebuilt.findLast((each) => mentions(each.pattern, parameter));
      return [parameter, ownIn(innermost?.subject ?? subject)];
    }),
  );
  return { own, rebuilt, sources };
}

/** `pattern` matched against `subject`, then, for a tuple subject, each element against its own. */
function matchedParts(pattern: Type, subject: Type): readonly Matched[] {
  const elements =
    pattern.kind === 'tuple' &&
    subject.kind === 'tuple' &&
    pattern.elements.length === subject.elements.length
      ? pattern.elements.flatMap((element, index) =>
          matchedParts(element, subject.elements[index] ?? element),
        )
      : [];
  return [{ pattern, subject }, ...elements];
}

/**
 * The declaring alias's parameters `argument` is built from, measured against the subject (the
 * banner): `whole` while nothing is built around the part read so far.
 */
function partsOf(argument: Type, reading: CaseReading, whole: boolean): readonly ArgumentPart[] {
  const matched = reading.rebuilt.find((each) => sameNormalForm(each.pattern, argument));
  if (matched !== undefined && matched.subject !== argument) {
    return partsOf(matched.subject, reading, whole);
  }
  switch (argument.kind) {
    case 'parameter': {
      const { declaration } = argument;
      const from = reading.own.has(declaration)
        ? [declaration as TypeBinder]
        : (reading.sources.get(declaration) ?? []);
      return from.map((each) => ({ from: each, whole }));
    }
    case 'field':
    case 'associated':
    case 'keys':
      return partsOf(argument.of, reading, whole);
    default:
      return typeChildren(argument).flatMap((child) => partsOf(child, reading, false));
  }
}

/** The uses of type `match` aliases `type` is or is built from, outermost first. */
function usesIn(type: Type): readonly Extract<Type, { readonly kind: 'match' }>[] {
  const inner = typeChildren(type).flatMap(usesIn);
  return type.kind === 'match' ? [type, ...inner] : inner;
}

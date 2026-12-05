/**
 * What a `type` place offers: the visible names of types, with namespaces, which qualify one
 * (`time.Duration`), and the words a type starts with (`typeWords`,
 * syntax/tokens/words/grammar-words.ts, which the parser's type tables are keyed by). An anonymous
 * struct type is written `{…}`, as the formatter prints it, so `struct` before its brace is not
 * offered; `infer` is offered only in a type `match` case's pattern.
 *
 * A trait is no type of its own, so a trait is offered only where a condition stands, beside the
 * types and shapes: after `extends` and `any`, which take a trait, a shape or a struct type
 * (proposal 22, Rules 1 and 3), after a bare part a site reads as a condition (`T: ‸`,
 * `type Key: ‸`, `[_]: ‸` in a shape, a case's pattern), and at a nested position of a condition
 * (`T: Box<‸`), where a condition's keywords are offered too. After `new`, only a shared struct is
 * built (§5.4).
 */

import { type Entity, namesType } from '../../../../compiler/binder/entities/index.ts';
import {
  conditionRelations,
  type TypeWord,
  typeWords,
} from '../../../../compiler/syntax/tokens/words/type-words.ts';
import type { SyntaxNode } from '../../../../compiler/syntax/tree/index.ts';
import {
  atNestedPosition,
  bareReadingOf,
  type ConditionRelation,
  relationsAt,
  siteOf,
} from '../../../../compiler/syntax/types/conditions.ts';
import { matchPlaceOf } from '../../../../compiler/syntax/types/type-matches.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Candidate } from '../candidate.ts';
import type { Cursor } from '../cursor.ts';
import { followsNew, type ParsedPlace } from '../placeholder/index.ts';
import { visibleNames } from '../visible.ts';
import { holderIn } from './grammar/chain.ts';
import { wordCandidates } from './grammar/words.ts';

export function offerType(
  cursor: Cursor,
  { parsed }: Extract<ParsedPlace, { readonly kind: 'type' }>,
): readonly Candidate[] {
  if (followsNew(cursor)) {
    return namesWhere(cursor, (entity) => isDeclared(entity, 'SharedStructDeclaration'));
  }
  // The chain ends at the placeholder's name, inside the type written there.
  const written = parsed.chain.at(-2) ?? unreachable('A type place writes a type.');
  const nested = atNestedPosition(parsed.tree, written);
  const condition = nested || siteOf(parsed.tree, written) === 'condition';
  return [
    ...namesWhere(
      cursor,
      (entity) => namesType(entity) && (condition || !isDeclared(entity, 'TraitDeclaration')),
    ),
    ...wordCandidates(offeredTypeWords(parsed, relationsStarting(parsed, written, nested))),
  ];
}

/**
 * The relations a condition may start with here: every one at a nested position of a condition,
 * those its site allows directly in a bare part a site reads as a condition (`T: ‸`, through
 * `relationsAt`), none elsewhere: `T: Shape & ‸` takes a trait, but no word.
 */
function relationsStarting(
  { chain, tree }: ParsedPlace['parsed'],
  written: SyntaxNode,
  nested: boolean,
): readonly ConditionRelation[] {
  if (nested) {
    return conditionRelations;
  }
  const holder = holderIn(chain, written);
  return holder?.kind === 'ConditionPart' &&
    holder.relation === undefined &&
    bareReadingOf(tree, holder) !== 'type'
    ? relationsAt(tree, holder)
    : [];
}

/**
 * The words a type starts with, as written here: `infer` only in a type `match` case's pattern,
 * where its variable is bound (`matchPlaceOf`), and of a condition's keywords only `relations`.
 */
function offeredTypeWords(
  { chain, tree }: ParsedPlace['parsed'],
  relations: readonly ConditionRelation[],
): readonly TypeWord[] {
  const placeholder = chain.at(-1);
  const inPattern = placeholder !== undefined && matchPlaceOf(tree, placeholder) === 'pattern';
  const startable = new Set<TypeWord>(relations);
  return typeWords.filter(
    (word) =>
      word !== 'struct' &&
      (word !== 'infer' || inPattern) &&
      (!conditionWords.has(word) || startable.has(word)),
  );
}

/** The visible names `keeps`, with the namespaces, which may qualify one. */
function namesWhere(cursor: Cursor, keeps: (entity: Entity) => boolean): readonly Candidate[] {
  return visibleNames(cursor, (entity) => entity.kind === 'namespace' || keeps(entity));
}

function isDeclared(entity: Entity, kind: SyntaxNode['kind']): boolean {
  return entity.kind === 'type' && entity.declaration.kind === kind;
}

/** The words starting a keyword condition, which stands where a type does (proposal 22, Rule 7). */
const conditionWords: ReadonlySet<TypeWord> = new Set(conditionRelations);

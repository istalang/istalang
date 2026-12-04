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
  bareSiteOf,
  isBoundPart,
} from '../../../../compiler/syntax/types/conditions.ts';
import { matchPlaceOf } from '../../../../compiler/syntax/types/type-matches.ts';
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
  const written = parsed.chain.at(-2);
  const nested = written !== undefined && atNestedPosition(parsed.tree, written);
  const traits = nested || askedAt(parsed) === 'condition';
  return [
    ...namesWhere(
      cursor,
      (entity) => namesType(entity) && (traits || !isDeclared(entity, 'TraitDeclaration')),
    ),
    ...wordCandidates(offeredTypeWords(parsed, nested)),
  ];
}

/**
 * The words a type starts with, as written here: `infer` only in a type `match` case's pattern,
 * where its variable is bound (`matchPlaceOf`), and a condition's keywords only at a nested position
 * of a condition, the one place each may stand.
 */
function offeredTypeWords(
  { chain, tree }: ParsedPlace['parsed'],
  nested: boolean,
): readonly TypeWord[] {
  const placeholder = chain.at(-1);
  const inPattern = placeholder !== undefined && matchPlaceOf(tree, placeholder) === 'pattern';
  return typeWords.filter(
    (word) =>
      word !== 'struct' && (word !== 'infer' || inPattern) && (!conditionWords.has(word) || nested),
  );
}

/** The visible names `keeps`, with the namespaces, which may qualify one. */
function namesWhere(cursor: Cursor, keeps: (entity: Entity) => boolean): readonly Candidate[] {
  return visibleNames(cursor, (entity) => entity.kind === 'namespace' || keeps(entity));
}

function isDeclared(entity: Entity, kind: SyntaxNode['kind']): boolean {
  return entity.kind === 'type' && entity.declaration.kind === kind;
}

/**
 * What the written type's holder asks for, through the meets it is a part of: a condition (a trait,
 * a shape or a type) after `any`, as an `extends` operand, or as a bare part a site reads as a
 * condition; else a type.
 */
function askedAt({ chain, tree }: ParsedPlace['parsed']): 'condition' | 'type' {
  let written = chain.at(-2);
  let holder = written === undefined ? undefined : holderIn(chain, written);
  // A meet's part stands where the meet does: `T: Shape & ‸` asks what `T: ‸` asks.
  while (written !== undefined && holder?.kind === 'MeetType') {
    written = holder;
    holder = holderIn(chain, holder);
  }
  if (written === undefined || holder === undefined) {
    return 'type';
  }
  if (holder.kind === 'AnyType') {
    return 'condition';
  }
  if (holder.kind !== 'ConditionPart' || holder.operand !== written) {
    return 'type';
  }
  return isBoundPart(holder) ||
    (holder.relation === undefined && bareSiteOf(tree, holder) === 'condition')
    ? 'condition'
    : 'type';
}

/** The words starting a keyword condition, which stands where a type does (proposal 22, Rule 7). */
const conditionWords: ReadonlySet<TypeWord> = new Set(conditionRelations);

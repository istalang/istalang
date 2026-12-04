/**
 * What a `type` place offers: the visible names of types, with namespaces, which qualify one
 * (`time.Duration`), and the words a type starts with (`typeWords`,
 * syntax/tokens/words/grammar-words.ts, which the parser's type tables are keyed by). An anonymous
 * struct type is written `{…}`, as the formatter prints it, so `struct` before its brace is not
 * offered; `infer` is offered only in a type `match` case's pattern.
 *
 * A trait is no type of its own, so a trait is offered only where a condition stands: alone after
 * `extends` and `any`, beside the types after a bare part a site reads as a condition (`T: ‸`,
 * `type Key: ‸`, `[_]: ‸` in a shape, a case's pattern). After `new`, only a shared struct is built
 * (§5.4).
 */

import { type Entity, namesType } from '../../../../compiler/binder/entities/index.ts';
import { type TypeWord, typeWords } from '../../../../compiler/syntax/tokens/words/type-words.ts';
import type { SyntaxNode } from '../../../../compiler/syntax/tree/index.ts';
import { bareSiteOf, isBoundPart } from '../../../../compiler/syntax/types/conditions.ts';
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
  const asked = askedAt(parsed);
  if (asked === 'trait') {
    return namesWhere(cursor, (entity) => isDeclared(entity, 'TraitDeclaration'));
  }
  const traits = asked === 'condition';
  return [
    ...namesWhere(
      cursor,
      (entity) => namesType(entity) && (traits || !isDeclared(entity, 'TraitDeclaration')),
    ),
    ...wordCandidates(offeredTypeWords(parsed)),
  ];
}

/**
 * The words a type starts with, as written here: `infer` only in a type `match` case's pattern,
 * where its variable is bound (`matchPlaceOf`), the one place it may stand.
 */
function offeredTypeWords({ chain, tree }: ParsedPlace['parsed']): readonly TypeWord[] {
  const placeholder = chain.at(-1);
  const inPattern = placeholder !== undefined && matchPlaceOf(tree, placeholder) === 'pattern';
  return typeWords.filter((word) => word !== 'struct' && (word !== 'infer' || inPattern));
}

/** The visible names `keeps`, with the namespaces, which may qualify one. */
function namesWhere(cursor: Cursor, keeps: (entity: Entity) => boolean): readonly Candidate[] {
  return visibleNames(cursor, (entity) => entity.kind === 'namespace' || keeps(entity));
}

function isDeclared(entity: Entity, kind: SyntaxNode['kind']): boolean {
  return entity.kind === 'type' && entity.declaration.kind === kind;
}

/**
 * What the written type's holder asks for, through the meets it is a part of: a trait after `any`
 * or as an `extends` operand, a type or a trait as a bare part's a site reads as a condition, else a
 * type.
 */
function askedAt({ chain, tree }: ParsedPlace['parsed']): 'trait' | 'condition' | 'type' {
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
    return 'trait';
  }
  if (holder.kind !== 'ConditionPart' || holder.operand !== written) {
    return 'type';
  }
  if (isBoundPart(holder)) {
    return 'trait';
  }
  return holder.relation === undefined && bareSiteOf(tree, holder) === 'condition'
    ? 'condition'
    : 'type';
}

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
  type ConditionPartNode,
  type ConditionRelation,
  relationsAt,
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
  const asked = askedAt(parsed);
  return [
    ...namesWhere(
      cursor,
      (entity) =>
        namesType(entity) &&
        (nested || asked.kind !== 'type' || !isDeclared(entity, 'TraitDeclaration')),
    ),
    ...wordCandidates(offeredTypeWords(parsed, relationsStarting(parsed, nested, asked))),
  ];
}

/**
 * The relations a condition may start with here: every one at a nested position of a condition,
 * those its site allows at a bare part's (`relationsAt`), none where no condition starts.
 */
function relationsStarting(
  { tree }: ParsedPlace['parsed'],
  nested: boolean,
  asked: Asked,
): readonly ConditionRelation[] {
  if (nested) {
    return conditionRelations;
  }
  return asked.kind === 'condition' ? relationsAt(tree, asked.part) : [];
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

/** What a written type's holder asks for (`askedAt`). */
type Asked =
  | { readonly kind: 'condition'; readonly part: ConditionPartNode }
  | { readonly kind: 'operand' | 'type' };

/**
 * What the written type's holder asks for, through the meets it is a part of: a whole condition,
 * a relation's word included, as a bare part a site reads as a condition (`T: ‸`); a trait, a shape
 * or a type after `any`, as an `extends` operand, or as a meet's part at a condition's site
 * (`T: Shape & ‸`), where no word may start one; else a type.
 */
function askedAt({ chain, tree }: ParsedPlace['parsed']): Asked {
  const part = chain.at(-2);
  const { written, holder, inMeet } =
    part === undefined
      ? { written: part, holder: undefined, inMeet: false }
      : outsideMeets(chain, part);
  if (holder === undefined) {
    return { kind: 'type' };
  }
  if (
    holder.kind === 'AnyType' ||
    (holder.kind === 'ConditionPart' && holder.relation === 'extends')
  ) {
    return { kind: holder.kind === 'AnyType' || holder.operand === written ? 'operand' : 'type' };
  }
  if (holder.kind !== 'ConditionPart' || holder.operand !== written) {
    return { kind: 'type' };
  }
  if (holder.relation !== undefined || bareReadingOf(tree, holder) === 'type') {
    return { kind: 'type' };
  }
  return inMeet ? { kind: 'operand' } : { kind: 'condition', part: holder };
}

/**
 * `written` and its holder, climbed out of the meets it is a part of, since a meet's part stands
 * where the meet does: `T: Shape & ‸` asks what `T: ‸` asks.
 */
function outsideMeets(chain: ParsedPlace['parsed']['chain'], part: SyntaxNode) {
  let written = part;
  let holder = holderIn(chain, written);
  let inMeet = false;
  while (holder?.kind === 'MeetType') {
    written = holder;
    holder = holderIn(chain, holder);
    inMeet = true;
  }
  return { written, holder, inMeet };
}

/** The words starting a keyword condition, which stands where a type does (proposal 22, Rule 7). */
const conditionWords: ReadonlySet<TypeWord> = new Set(conditionRelations);

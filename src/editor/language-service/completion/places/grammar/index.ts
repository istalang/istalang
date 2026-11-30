/**
 * What a `grammar` place offers: what the grammar admits at the position the cursor is in
 * (places/grammar/position.ts), never every keyword.
 *
 * - A block's item starts with a statement's word (places/grammar/words.ts), `elif` and `else`
 *   after an `if` chain still open, or whatever an operand starts with.
 * - After a short form's head, a name starts the call it is given, beside the words going on
 *   after an operand (§6.5).
 * - `&` passes a place that may change: a `let` variable, a reference parameter passing its
 *   caller's on, or a variable, `const` too, holding a shared struct's handle at any depth, since
 *   the place starts at the handle whatever it is read from (`&h->n`, `&holder.h->n`,
 *   `&hs[0]->n`, §7.3). The path from the name is left to the member list after it.
 * - `break`, `continue` and `hold(` name a scope around the cursor by its label (§7.1, §11.1).
 */

import type { Entity } from '../../../../../compiler/binder/entities/index.ts';
import type { Checker } from '../../../../../compiler/checker/check.ts';
import { unparenthesizedType } from '../../../../../compiler/syntax/types/readings.ts';
import { type Handlers, handlerOf } from '../../../../../foundation/structures/kind-table.ts';
import { variableType } from '../../../reading/variable-type.ts';
import type { Candidate } from '../../candidate.ts';
import type { Cursor } from '../../cursor.ts';
import type { ParsedPlace } from '../../placeholder/index.ts';
import { visibleNames } from '../../visible.ts';
import { operandCandidates, operandNames } from './expression.ts';
import { type GrammarPosition, grammarPositionAt } from './position.ts';
import { ifClauseWords, statementWordsIn, wordCandidates } from './words.ts';

type GrammarPlace = Extract<ParsedPlace, { readonly kind: 'grammar' }>;

export function offerGrammar(cursor: Cursor, place: GrammarPlace): readonly Candidate[] {
  const position = grammarPositionAt(cursor, place);
  return handlerOf(byPosition, position)(cursor, position, place);
}

const byPosition: Handlers<Cursor, GrammarPosition, [place: GrammarPlace], readonly Candidate[]> = {
  words: (_cursor, { words }) => wordCandidates(words),
  shortForm: (cursor, { words }) => [...operandNames(cursor), ...wordCandidates(words)],
  statement: (cursor, { surroundings, continuesIf }, place) => [
    ...operandCandidates(cursor, place, surroundings),
    ...wordCandidates([...statementWordsIn(surroundings), ...(continuesIf ? ifClauseWords : [])]),
  ],
  operand: (cursor, { surroundings }, place) => operandCandidates(cursor, place, surroundings),
  referenced: (cursor) =>
    visibleNames(cursor, (entity) => isChangeable(entity) || holdsHandle(cursor.checker, entity)),
  labels: (_cursor, { labels }) =>
    labels.map(({ text }): Candidate => ({ name: text, subject: { kind: 'label' } })),
};

/** A variable whose value holds a shared struct's handle at any depth, whose cells change (§5.4). */
function holdsHandle(checker: Checker, entity: Entity): boolean {
  if (entity.kind !== 'variable') {
    return false;
  }
  const type = variableType(checker, entity);
  return type !== undefined && checker.lookup.holdsShared(type);
}

/** A `let` variable, or a reference parameter, which passes the caller's place on (§7.1, §7.3). */
function isChangeable(entity: Entity): boolean {
  if (entity.kind !== 'variable') {
    return false;
  }
  const { owner } = entity;
  return (
    (owner.kind === 'VariableDeclaration' && owner.isMutable) ||
    (owner.kind === 'Parameter' &&
      owner.type !== undefined &&
      unparenthesizedType(owner.type).kind === 'ReferenceType')
  );
}

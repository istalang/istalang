/**
 * What may follow each modifier, read by the parser and by completion alike (grammar-words.ts).
 */

import type { Word } from './grammar-words.ts';
import { followersIn, headForms } from './head-forms.ts';
import { isKeyword, type Keyword } from './keywords.ts';

/**
 * The words that alone may follow each modifier where it stands as one: a head's next modifier or
 * keyword in print order (modifiers.ts), as in `async fn`, `shared struct` and `sendable async
 * fn` in a type; `transient let`; and `not in` (../../expressions/operators/index.ts) after an
 * operand.
 */
export const followers = {
  live: followersIn(headForms.function, 'live'),
  ista: followersIn(headForms.function, 'ista'),
  async: followersIn(headForms.function, 'async'),
  shared: followersIn(headForms.sharedStruct, 'shared'),
  sendable: followersIn(headForms.functionType, 'sendable'),
  inert: followersIn(headForms.functionType, 'inert'),
  transient: ['let'],
  not: ['in'],
} as const satisfies Partial<Record<Word, readonly Word[]>>;

export type Modifier = keyof typeof followers;

/**
 * What may follow a modifier besides `followers`' only where a top-level item starts: `ista const`
 * (§7.1).
 */
export const topLevelFollowers: Readonly<Partial<Record<Modifier, readonly Keyword[]>>> = {
  ista: followersIn(headForms.contextConstant, 'ista').filter(isKeyword),
};

/** The modifiers only keywords follow, which the parser reads by their token kinds. */
export type KeywordModifier = {
  [Each in Modifier]: (typeof followers)[Each][number] extends Keyword ? Each : never;
}[Modifier];

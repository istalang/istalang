/**
 * The types only a parameter or a function type's item writes (§7.3, §6.1, §6.4): `&T`, the
 * caller's place, and the words of a by-value one, `mut A`. Where each may stand is the parser's
 * (parser/grammar/parts/types/parameter-types.ts).
 */

import type { WordsWritten } from '../tokens/words/parameter-words.ts';
import type { NodeOf } from '../tree/node.ts';
import type { TypeNode } from './index.ts';

/** `&T`, valid only as a parameter's type (§7.3). */
export interface ReferenceType extends NodeOf<'ReferenceType'> {
  readonly referent: TypeNode;
}

/**
 * `mut`, `esc` or both, written before a by-value parameter's name or a function type's item
 * (§6.1, §6.4; ../tokens/words/parameter-words.ts), in any order.
 */
export interface ParameterWords extends NodeOf<'ParameterWords'>, WordsWritten {}

/**
 * `mut A`, `esc T`: a function type's item with its words, valid exactly where `&T` is, a function
 * type's parameters and the tuple `Fn<(mut A,), R>` writes them as (§6.4).
 */
export interface WordedType extends NodeOf<'WordedType'> {
  readonly words: ParameterWords;
  readonly item: TypeNode;
}

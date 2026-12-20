/**
 * What only a signature writes (§6.1, §6.4, §7.3): the types only a parameter or a function type's
 * item writes, `&T`, the caller's place, and the words of a by-value one, `mut A`, where each may
 * stand being the parser's (parser/grammar/parts/types/parameter-types.ts); and what follows the
 * parameters, alike on a function declaration, a function type and a lambda.
 */

import type { WordsWritten } from '../tokens/words/parameter-words.ts';
import type { Identifier, NodeOf } from '../tree/node.ts';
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

/**
 * What follows a signature's parameters, read and printed alike for a function declaration, a
 * function type and a lambda: its context clause and its result type, each where written (§6.1,
 * §6.1, §6.4).
 */
export interface SignatureTail {
  readonly using: UsingClause | undefined;
  readonly returnType: TypeNode | undefined;
}

/**
 * `using{g: Graph}`, `using Ctx`, `using S`, each maybe `as c` (§6.1): the context a function takes,
 * a struct type, a shape declaration's name or a type parameter, and the name its whole is bound
 * by, which a function type may not write.
 */
export interface UsingClause extends NodeOf<'UsingClause'> {
  readonly shape: TypeNode;
  readonly alias: Identifier | undefined;
}

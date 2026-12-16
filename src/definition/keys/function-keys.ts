/**
 * Functions numbered by their keys (docs/arch/definition.md, "Names"): lowering spells a key for
 * every function, the same in every program holding it, and a Definition persists each as a number
 * of 64 bits, its functions sorted by it, so a function's number is its key's position among the
 * program's keys.
 *
 * A key's number is its spelling's digest (digests.ts) read as a number: small, and two keys of
 * one program sharing one is refused as the program is numbered.
 */

import { spellingDigest } from './digests.ts';

/** The number a Definition persists for the function key spelled `spelled`. */
export function functionKeyOf(spelled: string): bigint {
  return BigInt(`0x${spellingDigest(spelled)}`);
}

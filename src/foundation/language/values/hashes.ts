/**
 * The hash arithmetic of the built-in maps' keys (index.ts): 32-bit FNV-1a over UTF-16 units, a map's
 * hash independent of its entries' order, and a composite's hash remembered with the size of the walk
 * that computed it, which a remembered hash costs again (§14, *Budgets*).
 */

/** A value's hash, with the size of the walk computing it: a step per part and per string unit. */
export interface Hashed {
  readonly hash: number;
  readonly size: number;
}

export function rememberHash<Value>(
  hashes: WeakMap<object, Hashed>,
  value: Value,
  hashed: Hashed,
): void {
  if (typeof value === 'object' && value !== null) {
    hashes.set(value, hashed);
  }
}

const fnvPrime = 0x01_00_01_93;
const fnvOffsetBasis = -0x7e_e3_62_3b;

/** Mixes a 32-bit hash with `next` (FNV-1a prime, wrapped in 32-bit signed arithmetic). */
export function mix(hash: number, next: number): number {
  return Math.imul(Math.imul(hash, fnvPrime) + next, 1);
}

/** A 32-bit FNV-1a hash of `text`'s UTF-16 units. */
export function hashText(text: string): number {
  let hash = fnvOffsetBasis;
  for (let index = 0; index < text.length; index += 1) {
    hash = mix(hash, text.charCodeAt(index));
  }
  return hash;
}

/** A map's hash: the 32-bit sum of its entry hashes, independent of entry order. */
export function mapHash(hashes: readonly number[]): number {
  let sum = 0;
  for (let at = 0; at < hashes.length; at += 2) {
    sum = Math.imul(sum + mix(hashes[at] ?? 0, hashes[at + 1] ?? 0), 1);
  }
  return mix(sum, hashes.length);
}

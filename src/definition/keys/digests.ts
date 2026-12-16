/**
 * A spelling's digest: the first 8 bytes of its SHA-256, read big-endian, written as 16 lowercase
 * hex digits. What a program keeps across builds by name, its functions' keys and its callers'
 * (§6.1), is the digest of the name's spelling: small, the same in every build of the source, and
 * holding nothing of the name or where it is written (§17.3).
 */

import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

/** How many bytes of a spelling's hash its digest keeps: 64 bits. */
const digestBytes = 8;

const digestText = /^[0-9a-f]{16}$/u;

/** The digest of `spelled`, as 16 lowercase hex digits. */
export function spellingDigest(spelled: string): string {
  return bytesToHex(sha256(utf8ToBytes(spelled)).subarray(0, digestBytes));
}

/** Whether `text` is a digest as `spellingDigest` writes one. */
export function isSpellingDigest(text: string): boolean {
  return digestText.test(text);
}

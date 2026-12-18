/**
 * JSON documents kept in step by version: a side that changes one sends the diff from the version it
 * changed to its own, and the other applies it only on that version. Knows nothing of Istalang or
 * the host: a document is any JSON value.
 *
 * - **One form for every document** (`canonical`): as `istalang/json`'s canonical text decodes, so
 *   equal values are equal wherever they were made (a runtime's bigints, a wire's numbers) and every
 *   integer stays exact. Documents and patches cross as that text (`text`, `read`), never through
 *   `JSON.stringify`.
 * - **Diffs are RFC 6902** (rfc6902: minimal array patches with no help from the app, an apply that
 *   refuses prototype keys; docs/work/hosted-app/research/json-diff.md). Its apply mutates in place,
 *   so a patch is applied to a copy, and one that doesn't apply gives none: the receiver resyncs.
 *   Mutating in place can't replace a root, so both ends diff and apply a document boxed one level
 *   down, whatever its root is.
 */

import { decodeJson, encodeJson } from 'istalang/json';
import { applyPatch, createPatch, type Operation } from 'rfc6902';

export type Patch = readonly Operation[];

/** A document at a version, the count of patches applied since it began at 1. */
export interface Versioned<D> {
  readonly version: number;
  readonly document: D;
}

/** `value` as every document is held. */
export const canonical = <T>(value: T): T => decodeJson(encodeJson(value)) as T;

/** A document or a patch as the text that crosses. */
export const text = (value: unknown): string => encodeJson(value);

/** What `text` wrote, read back in canonical form. */
export const read = (written: string): unknown => decodeJson(written);

/** A document one level down, so a patch never replaces the root it is applied to. */
const boxed = <D>(document: D) => ({ document });

/** The patch from `from` to `to`, both canonical. */
export const diff = (from: unknown, to: unknown): Patch => createPatch(boxed(from), boxed(to));

/** `document` with `patch` applied, a new value; none if any operation doesn't apply. */
export function applied<D>(document: D, patch: Patch): D | undefined {
  const box = boxed(structuredClone(document));
  return applyPatch(box, [...patch]).every((result) => result === null) ? box.document : undefined;
}

/**
 * `stored` moved on by `patch`, if `base` is its version and the patch applies; none otherwise,
 * the sender's document being stale.
 */
export function accepted<D>(
  stored: Versioned<D>,
  base: number,
  patch: Patch,
): Versioned<D> | undefined {
  if (base !== stored.version) {
    return undefined;
  }
  const document = applied(stored.document, patch);
  return document === undefined ? undefined : { version: stored.version + 1, document };
}

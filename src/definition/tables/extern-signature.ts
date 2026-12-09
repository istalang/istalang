/**
 * The signature an extern's native is bound with (functions.ts, "An extern is its key and
 * signature"): its entry's own, or, in an entry the instances of a generic extern share, completed
 * per instance by the types its dictionary holds, so a native sees one signature whatever folded.
 */

import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { DictionaryItem } from './dictionaries.ts';
import type { ExternFunction, SignatureType } from './functions.ts';
import type { TypeReference } from './types.ts';

/** An extern's signature as its instance has it: what each parameter is, and its result. */
export interface ExternSignature {
  readonly parameters: readonly TypeReference[];
  readonly result: TypeReference;
}

/** An extern entry's signature as it names it, a type its instances differ in read from a slot. */
export type SharedSignature = Pick<ExternFunction, 'parameters' | 'result'>;

/** The type an instance's dictionary holds at a slot its extern's signature reads. */
export type SignatureTypeAt = (slot: number) => TypeReference;

/**
 * The signature `signature` names, as its native is bound with it for the instance whose dictionary
 * holds each type it reads at its slot (`typeAt`); an entry no instances share reads none.
 */
export function externSignatureOf(
  { parameters, result }: SharedSignature,
  typeAt: SignatureTypeAt = (slot) => unreachable(`An unshared extern reads slot ${slot}.`),
): ExternSignature {
  const typeOf = (type: SignatureType): TypeReference =>
    type.kind === 'slot' ? typeAt(type.slot) : type;
  return { parameters: parameters.map(({ type }) => typeOf(type)), result: typeOf(result) };
}

/** The type a Definition's dictionary of `items` holds at `slot`, for `externSignatureOf`. */
export function signatureTypeIn(items: readonly DictionaryItem[]): SignatureTypeAt {
  return (slot) => {
    const item = items[slot];
    return item?.kind === 'signatureType'
      ? item.type
      : unreachable(`An extern's slot ${String(slot)} holds no type.`);
  };
}

/** Whether `entry` is shared by instances, its signature reading their dictionaries. */
export function readsDictionary({ parameters, result }: ExternFunction): boolean {
  return [...parameters.map(({ type }) => type), result].some(({ kind }) => kind === 'slot');
}

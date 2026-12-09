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

/**
 * The signature `signature` names, as its native is bound with it for the instance whose dictionary
 * holds `items`; none for an entry no instances share.
 */
export function externSignatureOf(
  { parameters, result }: SharedSignature,
  items: readonly DictionaryItem[] = [],
): ExternSignature {
  const typeOf = (type: SignatureType): TypeReference => {
    if (type.kind !== 'slot') {
      return type;
    }
    const item = items[type.slot];
    return item?.kind === 'signatureType'
      ? item.type
      : unreachable(`An extern's slot ${String(type.slot)} holds no type.`);
  };
  return { parameters: parameters.map(({ type }) => typeOf(type)), result: typeOf(result) };
}

/** Whether `entry` is shared by instances, its signature reading their dictionaries. */
export function readsDictionary({ parameters, result }: ExternFunction): boolean {
  return [...parameters.map(({ type }) => type), result].some(({ kind }) => kind === 'slot');
}

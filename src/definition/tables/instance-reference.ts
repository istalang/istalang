/**
 * The instance reference (docs/arch/definition.md, "Generics"): what every table, runtime state and
 * snapshot holds for an instance; and an instance's fingerprint, what another build knows it by. A module of its own, beneath both the type table, whose entries
 * name instances, and the dictionaries, whose items name types, so neither imports the other.
 *
 * - **One field per meaning:** an entry no instances share, or a dictionary, which already names the
 *   entry it is of; a reference can't name an entry and a dictionary of another.
 */

import { z } from 'zod';
import { type DictionaryId, dictionaryId, type FunctionId, functionId } from '../table-ids.ts';

/**
 * An instance: an entry no instances share, or the dictionary of one instance of a shared entry;
 * what a table refers to an instance by (a start's encoder, a type's `dispose` and encoder).
 */
export const instanceReference = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('entry'), function: functionId }),
  z.strictObject({ kind: z.literal('instance'), dictionary: dictionaryId }),
]);

export type InstanceReference = z.output<typeof instanceReference>;

/**
 * An instance's fingerprint (docs/arch/definition.md, "Fingerprints"), digested as a key's number is
 * (../keys/key-numbers.ts): two builds' instances of one key and one fingerprint run unchanged
 * code, so a frame one persisted may resume in the other; any other pair may not.
 */
export const fingerprint = z.bigint();

/** What tells instances apart as a map's key: the entry, or the dictionary where the entry is shared. */
export function instanceKey(instance: InstanceReference): string {
  return instance.kind === 'entry' ? `f${instance.function}` : `d${instance.dictionary}`;
}

/** The instance a closure of entry `entry` runs as, carrying `dictionary` where its entry is shared. */
export function instanceRunning(entry: FunctionId, dictionary?: DictionaryId): InstanceReference {
  return dictionary === undefined
    ? { kind: 'entry', function: entry }
    : { kind: 'instance', dictionary };
}

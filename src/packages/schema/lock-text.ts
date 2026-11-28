/**
 * The lockfile as source (proposal 18, `package-lock.ista`): what the package manager writes, an
 * ordinary module exporting `const lock = Lock: …`, written by the schema's one writer
 * (schema-text.ts). Entries go in the order of their copy paths' code units, so a lock written
 * again for an unchanged resolution is the same text; decoding the text (codec.ts) gives the lock
 * back.
 */

import { compareOrdered } from '../../foundation/language/values/order.ts';
import type { Lock, Locked, Pinned } from '../lock.ts';
import { lockConstant } from './manifest-check.ts';
import { schemaModuleText, type WrittenValue, writtenString } from './schema-text.ts';

/** The source of the lockfile stating `lock`, formatted. */
export function lockText(lock: Lock): string {
  const entries = [...lock]
    .sort(([first], [second]) => compareOrdered(first, second))
    .map(([copy, locked]) => [copy, lockedValue(locked)] as const);
  return schemaModuleText(lockConstant, {
    kind: 'struct',
    type: 'Lock',
    fields: [['packages', { kind: 'map', entries }]],
  });
}

function lockedValue({ name, version, source }: Locked): WrittenValue {
  return {
    kind: 'struct',
    type: 'Locked',
    fields: [
      ['name', writtenString(name)],
      ['version', writtenString(version)],
      ['source', pinnedValue(source)],
    ],
  };
}

function pinnedValue(pinned: Pinned): WrittenValue {
  const fields: readonly (readonly [string, string])[] =
    pinned.kind === 'git'
      ? [
          ['url', pinned.url],
          ['ref', pinned.ref],
          ['dir', pinned.dir],
          ['commit', pinned.commit],
          ['hash', pinned.hash],
        ]
      : [['dir', pinned.dir]];
  return {
    kind: 'variant',
    type: 'Pinned',
    name: pinned.kind === 'git' ? 'Git' : 'Path',
    fields: fields.map(([field, value]) => [field, writtenString(value)]),
  };
}

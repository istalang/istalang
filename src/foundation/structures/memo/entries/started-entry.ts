/** An entry as it starts to be computed or taken over (index.ts): nothing read, made or answered yet. */

import type { Entry } from './entry.ts';

/** The entry of `key` in the table named `table`, asked for in `context`, the `order`-th its revision starts. */
export function startedEntry<Note>(
  table: string,
  { key, context, order }: Pick<Entry<Note>, 'key' | 'context' | 'order'>,
): Entry<Note> {
  return {
    table,
    key,
    context,
    value: undefined,
    running: true,
    reads: new Set(),
    log: [],
    inputsRead: undefined,
    notesGiven: undefined,
    notes: [],
    order,
    lowest: order,
    open: true,
    reachedRunning: false,
    member: false,
    walk: 0,
    judgedBy: 0,
    isAlike: false,
  };
}

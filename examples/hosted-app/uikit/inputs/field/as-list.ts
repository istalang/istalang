/**
 * One control drawing a single and a multi component alike (a select's picker, an upload's): an
 * editable of one value or none seen as a list of at most one.
 */

import type { Edited } from '../../kit/ui.ts';

/** An editable of one value or none as a list of at most one, so one control draws both: an edit keeps
 * the list's last value. */
export const asList = <T>({ value, edit }: Edited<T | null>): Edited<T[]> => ({
  value: value === null ? [] : [value],
  edit: (values) => edit(values.at(-1) ?? null),
});

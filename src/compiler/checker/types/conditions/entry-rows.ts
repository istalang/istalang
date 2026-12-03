/**
 * A row of fields checked against a shape (§8.1): each entry the shape names, then every other field
 * against its `[_]`. What a field's evidence is, and what a lack is, are the caller's: a known shape
 * implying another (../implication.ts), a struct's fields meeting one
 * (types/traits/conditions/shortfalls.ts).
 */

import type { Condition, Shape } from '../type/conditions.ts';

/** How a row of fields is checked against a shape: its fields, and the check of each. */
export interface RowChecks<Evidence, Lack> {
  readonly field: (name: string) => Evidence | undefined;
  readonly entries?: (() => Iterable<readonly [name: string, evidence: Evidence]>) | undefined;
  readonly check: (
    name: string,
    evidence: Evidence | undefined,
    condition: Condition,
  ) => Lack | undefined;
}

/**
 * The first lack of a row against `shape`: each entry, then every field it names none of against
 * its `[_]`. Wildcards inspect each field occurrence, including duplicate names during error
 * recovery.
 */
export function checkEntries<Evidence, Lack>(
  shape: Shape,
  row: RowChecks<Evidence, Lack>,
): Lack | undefined {
  for (const { field, condition } of shape.entries) {
    const lacking = row.check(field, row.field(field), condition);
    if (lacking !== undefined) {
      return lacking;
    }
  }
  if (shape.others !== undefined) {
    const required = new Set(shape.entries.map((entry) => entry.field));
    for (const [name, evidence] of row.entries?.() ?? []) {
      if (!required.has(name)) {
        const lacking = row.check(name, evidence, shape.others);
        if (lacking !== undefined) {
          return lacking;
        }
      }
    }
  }
  return undefined;
}

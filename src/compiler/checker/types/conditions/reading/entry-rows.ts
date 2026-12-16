/**
 * A row of fields read against a shape (§8.1): each entry the shape names, then every other field
 * against its `[_]`. What a field's evidence is, and how a row's answers combine, are the caller's:
 * a known shape implying another (../implication.ts), a struct's fields meeting one
 * (resolution/meets/). Without a row, a shape asks its entries' conditions and its `[_]`'s
 * (`entryConditionsOf`), which, with its variables', are the conditions within a condition
 * (`conditionsWithin`).
 */

import type { Alternative, Condition, Shape } from '../../type/conditions/conditions.ts';

/** The conditions `shape` asks of fields: each entry's, then its `[_]`'s. */
export function entryConditionsOf(shape: Shape): readonly Condition[] {
  return [
    ...shape.entries.map((entry) => entry.condition),
    ...(shape.others ? [shape.others] : []),
  ];
}

/** A row's fields: by name, and every one for `[_]`. */
export interface Row<Evidence> {
  readonly field: (name: string) => Evidence | undefined;
  readonly entries?: (() => Iterable<readonly [name: string, evidence: Evidence]>) | undefined;
}

/** A field of a row, with its evidence, and the condition the shape asks of it. */
export interface RowEntry<Evidence> {
  readonly name: string;
  readonly evidence: Evidence | undefined;
  readonly condition: Condition;
}

/**
 * Each field of `row` with what `shape` asks of it: each entry, then every field it names none of
 * against its `[_]`. Wildcards read each field occurrence, including duplicate names during error
 * recovery.
 */
export function* rowEntries<Evidence>(
  shape: Shape,
  row: Row<Evidence>,
): Generator<RowEntry<Evidence>> {
  for (const { field, condition } of shape.entries) {
    yield { name: field, evidence: row.field(field), condition };
  }
  if (shape.others !== undefined) {
    const required = new Set(shape.entries.map((entry) => entry.field));
    for (const [name, evidence] of row.entries?.() ?? []) {
      if (!required.has(name)) {
        yield { name, evidence, condition: shape.others };
      }
    }
  }
}

/**
 * `condition` and every condition within it, its exact types' rests, its shapes' entries' and its
 * variables', at any depth.
 */
export function conditionsWithin(condition: Condition): readonly Condition[] {
  return [
    condition,
    ...condition.alternatives.flatMap(conditionsNestedIn).flatMap(conditionsWithin),
  ];
}

/** The conditions `alternative` holds: an exact type's rest, its shape's entries', its variables'. */
export function conditionsNestedIn(alternative: Alternative): readonly Condition[] {
  return 'rest' in alternative
    ? [alternative.rest]
    : [
        ...(alternative.shape === undefined ? [] : entryConditionsOf(alternative.shape)),
        ...alternative.variables.map((variable) => variable.condition),
      ];
}

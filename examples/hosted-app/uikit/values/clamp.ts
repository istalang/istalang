/**
 * A value held within bounds the view gives, either of which may be none: the renderer draws
 * whatever a view hands it (a number input's min/max, a date's, a bar's percent, a page number, a
 * scale's step), so it clamps rather than refuses. A value that doesn't order by itself (a date's
 * text, compared by its day) is clamped by a `key`, which it must then give.
 */

type Ordered = number | bigint | string;

/** `value` raised to `min` and lowered to `max`. */
export function clamp<T extends Ordered>(value: T, min: T | null, max: T | null): T;
/** `value` raised to `min` and lowered to `max`, compared by `key`. */
export function clamp<T>(value: T, min: T | null, max: T | null, key: (each: T) => Ordered): T;
export function clamp<T>(
  value: T,
  min: T | null,
  max: T | null,
  key: (each: T) => Ordered = (each) => each as Ordered,
): T {
  if (min !== null && key(value) < key(min)) {
    return min;
  }
  return max !== null && key(value) > key(max) ? max : value;
}

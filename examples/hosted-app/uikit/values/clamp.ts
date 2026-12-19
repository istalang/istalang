/**
 * A value held within bounds the view gives, either of which may be none: the renderer draws
 * whatever a view hands it (a number input's min/max, a date's, a bar's percent, a page number, a
 * scale's step), so it clamps rather than refuses. Compared by `key`, so dates clamp by their day.
 */

/** `value` raised to `min` and lowered to `max`, compared by `key` (the value itself by default). */
export const clamp = <T>(
  value: T,
  min: T | null,
  max: T | null,
  key: (each: T) => number | bigint | string = (each) => each as number | bigint | string,
): T => {
  if (min !== null && key(value) < key(min)) {
    return min;
  }
  return max !== null && key(value) > key(max) ? max : value;
};

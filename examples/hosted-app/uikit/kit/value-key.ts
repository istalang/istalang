/**
 * An app's value as the kit keys it on the screen: a choice's value (values/option/choice-value.ts),
 * a table's sort key. Such a value crosses as its JSON, which ista writes canonically, so equal
 * values have one key and are one value (`sameValue`).
 *
 * - **The key is URI-encoded**, since react-aria finds an item by its key in a CSS selector, where
 *   a JSON string's quotes would need escapes every DOM must read alike.
 * - A pick goes back as the value itself (`valueOfKey`), never the key.
 */

import { encodeJson } from 'istalang/json';

/** A value as the key a collection or an input takes. */
export const valueKey = (value: unknown): string => encodeURIComponent(encodeJson(value));

/** Whether two values are one. */
export const sameValue = (a: unknown, b: unknown) => valueKey(a) === valueKey(b);

/** The value among `values` whose key is `key`: what a person picked. */
export const valueOfKey = <T>(values: readonly T[], key: string | number): T | undefined =>
  values.find((value) => valueKey(value) === String(key));

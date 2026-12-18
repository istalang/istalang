/**
 * JSON as text, for the wire and for reading: a value a runtime hands a host holds its integers as
 * `bigint`s (wire.ts `Json`), written here as the numbers they are, which JSON.stringify alone
 * refuses.
 */

const bigintsAsNumbers = (_key: string, value: unknown) =>
  typeof value === 'bigint' ? Number(value) : value;

/** `value` as JSON text, every `bigint` written as a number. */
export const jsonText = (value: unknown): string => JSON.stringify(value, bigintsAsNumbers);

/** A time in milliseconds since the epoch as ISO 8601, as a `Time` crosses as JSON. */
export const isoAt = (at: bigint): string => new Date(Number(at)).toISOString();

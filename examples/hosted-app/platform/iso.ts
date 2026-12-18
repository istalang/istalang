/** A time in milliseconds since the epoch as ISO 8601, as a `Time` crosses as JSON. */
export const isoAt = (at: bigint): string => new Date(Number(at)).toISOString();

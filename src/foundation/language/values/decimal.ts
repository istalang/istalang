/** Decimal's canonical base-ten parts, shared at the literal-service and native boundaries. */
export interface DecimalParts {
  readonly units: bigint;
  readonly scale: bigint;
}

/** The Decimal extern's persisted payload, whether built by a literal or by a native. */
export function decimalPayload({ units, scale }: DecimalParts): readonly [bigint, bigint] {
  return [units, scale];
}

/** The identity of a canonical Decimal, including as an exhaustiveness or constant-map key. */
export function decimalKey({ units, scale }: DecimalParts): string {
  return `Decimal:${units}:${scale}`;
}
export function sameDecimal(left: DecimalParts, right: DecimalParts): boolean {
  return left.units === right.units && left.scale === right.scale;
}

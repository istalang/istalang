/**
 * A value of no fixed shape (zod's `unknown`, an extern's payload) as Avro holds it: its canonical
 * JSON text (../../codec.ts), read back with every whole number a bigint, as a payload holds it
 * (`exactIntegers`).
 */

import avsc from 'avsc/etc/browser/avsc-types.js';
import { decodeJson, encodeJson, exactIntegers } from '../../codec.ts';

// biome-ignore-start lint/style/useThisInClassMethods: avsc calls a logical type's conversions as its methods.
export class JsonType extends avsc.types.LogicalType {
  protected override _toValue(value: unknown): string {
    return encodeJson(value);
  }

  protected override _fromValue(text: string): unknown {
    return exactIntegers(decodeJson(text));
  }
}
// biome-ignore-end lint/style/useThisInClassMethods: avsc calls a logical type's conversions as its methods.

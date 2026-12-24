/**
 * A union as Avro holds it: avsc's wrapped union, each value wrapped in the branch it picks as it is
 * written (../../branches.ts) and unwrapped as it is read, so neither side sees the wrapping.
 */

import avsc from 'avsc/etc/browser/avsc-types.js';
import type { AvroSchema, WrappedUnionType } from '../avsc-types.ts';
import { type BranchWrapper, wrapperOf } from './branch-wrapper.ts';

/** The schema of a union: its branches, how a value picks one, and what Avro's null stands for. */
export type UnionSchema = AvroSchema[] & {
  readonly logicalType: string;
  readonly branchOf: (value: unknown) => number;
  readonly nullValue: null | undefined;
};

/** A branch's value as avsc's wrapped union reads it. */
interface Wrapped {
  readonly unwrap: () => unknown;
}

export class UnionType extends avsc.types.LogicalType {
  readonly #branchOf: (value: unknown) => number;
  readonly #nullValue: null | undefined;
  /** Each branch's wrapper; none for Avro's null, which stands bare. */
  readonly #wrappers: readonly (BranchWrapper | undefined)[];

  constructor(schema: UnionSchema, options?: unknown) {
    super(schema as unknown as AvroSchema, options);
    this.#branchOf = schema.branchOf;
    this.#nullValue = schema.nullValue;
    this.#wrappers = (this.underlyingType as WrappedUnionType).types.map(({ branchName }) =>
      branchName === undefined || branchName === 'null' ? undefined : wrapperOf(branchName),
    );
  }

  protected override _toValue(value: unknown): unknown {
    return this.#wrappers[this.#branchOf(value)]?.(value) ?? null;
  }

  protected override _fromValue(wrapped: Wrapped | null): unknown {
    return wrapped === null ? this.#nullValue : wrapped.unwrap();
  }
}

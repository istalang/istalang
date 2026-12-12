/**
 * The struct comprehension a field loop's passes build (§5.2), as a loop run at run time builds it:
 * where nothing past the loop reads a value of its passes but the struct made of their parts, the
 * loop makes the struct before its first pass, none of its fields set, and each pass stores its
 * part into its field, which a pass reads by pass; what makes it after the loop stores its other
 * fields (../operations.ts).
 *
 * A struct behind a handle, or one shared as a value, is made where it is written, so its loop is
 * left as written.
 */

import type { Place } from '../../../../definition/instructions/places.ts';
import type { Register } from '../../../../definition/operands.ts';
import type { TypeReference } from '../../../../definition/tables/types.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { BlockId, FlowFunction, ValueId } from '../../../checker/surface/flow/flow-ir.ts';
import type { FlowPosition } from '../../../checker/surface/flow/uses.ts';
import { inFieldOrder } from '../../../checker/types/type/fields/field-order.ts';
import type { AnonymousStructType, NominalType } from '../../../checker/types/type/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { CodeContext, FunctionContext } from '../../context.ts';
import { concreteType } from '../variables.ts';

/** What a loop's passes give past it: nothing, a comprehension's parts, or what keeps it as written. */
export type PassesGive =
  | { readonly kind: 'nothing' }
  | { readonly kind: 'comprehension'; readonly comprehension: Comprehension }
  | { readonly kind: 'more' };

/** A struct comprehension a loop run at run time builds. */
export interface Comprehension {
  /** Each pass's part, by pass. */
  readonly parts: readonly ValueId[];
  /** The register every pass's part is in, read as the first pass's. */
  readonly part: Register;
  /** Each pass's field, by its position in the struct's layout. */
  readonly fields: readonly number[];
  /** The struct's type, as a register holds it. */
  readonly type: TypeReference;
}

/** What finding a comprehension reads of the flow being written. */
export interface ComprehensionScope {
  readonly flow: FlowFunction;
  /** The context the block `block` is written in. */
  readonly contextOf: (block: BlockId) => FunctionContext;
  /** The register of each value given one so far. */
  readonly values: ReadonlyMap<ValueId, Register>;
  readonly reads: ReadonlyMap<ValueId, readonly FlowPosition[]>;
  readonly registerOf: (value: ValueId) => Register;
}

/** Where past their loop (`inLoop` its blocks) the values in the passes' registers `owns` are read. */
function readPastOf(
  { values, reads }: ComprehensionScope,
  owns: readonly (readonly Register[])[],
  inLoop: (block: BlockId) => boolean,
): ReadonlyMap<ValueId, readonly FlowPosition[]> {
  const own = new Set(owns.flat());
  return new Map(
    [...values].flatMap(([value, register]) => {
      const read = own.has(register) ? (reads.get(value) ?? []) : [];
      const past = read.filter(({ block }) => !inLoop(block));
      return past.length === 0 ? [] : [[value, past] as const];
    }),
  );
}

/**
 * What the passes owning `owns` registers each give past their loop (`inLoop` its blocks),
 * `asFirst` reading a later pass's register as the first's.
 */
export function passesGive(
  scope: ComprehensionScope,
  {
    owns,
    asFirst,
    inLoop,
  }: {
    readonly owns: readonly (readonly Register[])[];
    readonly asFirst: ReadonlyMap<Register, Register>;
    readonly inLoop: (block: BlockId) => boolean;
  },
): PassesGive {
  const { flow, contextOf, registerOf } = scope;
  const readPast = readPastOf(scope, owns, inLoop);
  if (readPast.size === 0) {
    return { kind: 'nothing' };
  }
  const positions = [...readPast.values()].flat();
  const [position] = positions;
  const made =
    position === undefined ? undefined : flow.blocks[position.block]?.operations[position.index];
  const one = positions.every(
    (each) => each.block === position?.block && each.index === position.index,
  );
  if (position === undefined || made?.op !== 'make' || made.made.kind !== 'struct' || !one) {
    return { kind: 'more' };
  }
  const parts = owns.map((own) =>
    [...readPast.keys()].filter((value) => own.includes(registerOf(value))),
  );
  const [first] = parts.map((each) => each[0]);
  const part = first === undefined ? undefined : registerOf(first);
  const single = parts.every(
    (each) =>
      each.length === 1 &&
      each[0] !== undefined &&
      (asFirst.get(registerOf(each[0])) ?? registerOf(each[0])) === part,
  );
  const context = contextOf(position.block);
  const checked = flow.values[made.into]?.type;
  const type = concreteType(
    context,
    checked ?? unreachable(`Value ${made.into} was never checked.`),
  );
  const struct = type.kind === 'nominal' || type.kind === 'anonymous' ? type : undefined;
  const { declared, types } = context.tables;
  if (
    !single ||
    part === undefined ||
    struct === undefined ||
    declared.sharedValueOf(struct) !== undefined
  ) {
    return { kind: 'more' };
  }
  const layout = inFieldOrder(declared.fieldsOf(struct) ?? []);
  const values = parts.flat();
  const { fields: names } = made.made;
  const fields = values.map((value) => {
    const name = names[made.parts.indexOf(value)];
    return layout.findIndex((field) => field.name === name);
  });
  return fields.includes(-1)
    ? { kind: 'more' }
    : {
        kind: 'comprehension',
        comprehension: { parts: values, part, fields, type: types.reference(struct) },
      };
}

/**
 * Stores each of `named` into its field of the struct of `type` in `struct`, as a struct a field
 * loop run at run time made is given its other fields (flow/field-loops/comprehensions.ts).
 */
export function storeFields(
  context: CodeContext,
  {
    struct,
    type,
    named,
  }: {
    readonly struct: Register;
    readonly type: NominalType | AnonymousStructType;
    readonly named: ReadonlyMap<string, Register>;
  },
  span: AnchoredSpan,
): void {
  const { code } = context;
  inFieldOrder(context.tables.declared.fieldsOf(type) ?? []).forEach((field, at) => {
    const value = named.get(field.name);
    if (value !== undefined) {
      const place: Place = {
        root: { kind: 'register', register: struct },
        path: [{ kind: 'field', field: at }],
      };
      code.emit({ kind: 'store', span, place, value: code.take(value, span) });
    }
  });
}

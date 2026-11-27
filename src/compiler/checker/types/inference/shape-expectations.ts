/**
 * A partial anonymous-shape expectation fixes only the fields the assignment takes (§4.5).
 * Once an argument exposes the rest of its shape, ordinary expected-type inference can guide
 * its producers through a generic call while stored fields retain their own representation.
 */
import { type Fitting, fitOf } from '../fitting/fit/index.ts';
import { declaresDefault } from '../type/fields/field-defaults.ts';
import type { FieldExpectations, OpenKey, Type } from '../type/index.ts';
import { shapeType } from '../type/index.ts';
import type { SystemReading } from './system-reading.ts';
import type { LowerBound } from './variable-bounds.ts';

export function shapeFields(key: OpenKey): FieldExpectations | undefined {
  return key.kind === 'Variable' && key.origin.of === 'fields' ? key.origin.fields : undefined;
}

export function expectedField(
  fields: FieldExpectations | undefined,
  name: string,
  count: number,
): Type | undefined {
  return fields?.named.get(name) ?? (count === 1 ? fields?.positional : undefined);
}

export function shapeExpected(
  key: OpenKey,
  reading: SystemReading,
  tentative: (part: Type) => Type | undefined,
): Type | undefined {
  const fields = shapeFields(key);
  if (fields === undefined) {
    return undefined;
  }
  const { lower } = reading.boundsOf(key);
  const projected: LowerBound[] = [];
  for (const bound of lower) {
    const shape = bound.type;
    if (shape.kind !== 'anonymous') {
      return undefined;
    }
    const parts = shape.fields.map((field) => ({
      ...field,
      type:
        expectedField(fields, field.name, shape.fields.length) ??
        tentative(field.type) ??
        field.type,
    }));
    projected.push({ ...bound, type: shapeType(shape.origin, parts) });
  }
  return projected.length === 0 ? undefined : reading.join(key, projected, []);
}

/**
 * Whether `target` takes a struct literal of shape `shape` (§5.2): a struct, not a shape, whose
 * fields as a shape the literal's fit, those it leaves out having defaults.
 */
export function takesShape(target: Type, shape: Type, fitting: Fitting): boolean {
  const fields = shapeTaking(target, shape, fitting);
  return fields !== undefined && fitOf(shape, fields, fitting) !== undefined;
}

/**
 * The fields of `target`, a struct, a literal of `shape` must give, as a shape: those it gives, and
 * those without a default (§5.2); undefined for a target that is no struct.
 */
export function shapeTaking(target: Type, shape: Type, fitting: Fitting): Type | undefined {
  if (shape.kind !== 'anonymous' || target.kind !== 'nominal') {
    return undefined;
  }
  const given = new Set(shape.fields.map(({ name }) => name));
  return fitting.shapeOf(target, (field) => given.has(field.name) || !declaresDefault(field));
}

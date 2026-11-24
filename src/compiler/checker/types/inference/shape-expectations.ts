/**
 * A partial anonymous-shape expectation fixes only the fields the assignment takes (§4.5).
 * Once an argument exposes the rest of its shape, ordinary expected-type inference can guide
 * its producers through a generic call while stored fields retain their own representation.
 */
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

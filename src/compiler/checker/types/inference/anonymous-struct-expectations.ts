/**
 * A partial anonymous struct expectation fixes only the fields the assignment takes (§4.5). Once an
 * argument exposes the rest of its anonymous struct, ordinary expected-type inference can guide its
 * producers through a generic call while stored fields retain their own representation.
 */
import { type Fitting, fitOf } from '../fitting/fit/index.ts';
import { anonymousStructType } from '../type/fields/anonymous-structs.ts';
import { declaresDefault } from '../type/fields/field-defaults.ts';
import type { FieldExpectations, OpenKey, Type } from '../type/index.ts';
import type { SystemReading } from './system-reading.ts';
import type { LowerBound } from './variable-bounds.ts';
import { anonymousStructFields } from './variables.ts';

export function expectedField(
  fields: FieldExpectations | undefined,
  name: string,
  count: number,
): Type | undefined {
  return fields?.named.get(name) ?? (count === 1 ? fields?.positional : undefined);
}

export function anonymousStructExpected(
  key: OpenKey,
  reading: SystemReading,
  tentative: (part: Type) => Type | undefined,
): Type | undefined {
  const fields = anonymousStructFields(key);
  if (fields === undefined) {
    return undefined;
  }
  const { lower } = reading.boundsOf(key);
  const projected: LowerBound[] = [];
  for (const bound of lower) {
    const anonymousStruct = bound.type;
    if (anonymousStruct.kind !== 'anonymous') {
      return undefined;
    }
    const parts = anonymousStruct.fields.map((field) => ({
      ...field,
      type:
        expectedField(fields, field.name, anonymousStruct.fields.length) ??
        tentative(field.type) ??
        field.type,
    }));
    projected.push({ ...bound, type: anonymousStructType(anonymousStruct.origin, parts) });
  }
  return projected.length === 0 ? undefined : reading.join(key, projected, []);
}

/**
 * Whether `target` takes a struct literal of `anonymousStruct` (§5.2): a struct, not an anonymous
 * struct, whose fields as an anonymous struct the literal's fit, those it leaves out having
 * defaults.
 */
export function takesAnonymousStruct(
  target: Type,
  anonymousStruct: Type,
  fitting: Fitting,
): boolean {
  const fields = anonymousStructTaking(target, anonymousStruct, fitting);
  return fields !== undefined && fitOf(anonymousStruct, fields, fitting) !== undefined;
}

/**
 * The fields of `target`, a struct, a literal of `anonymousStruct` must give, as an anonymous
 * struct: those it gives, and those without a default (§5.2); undefined for a target that is no
 * struct.
 */
export function anonymousStructTaking(
  target: Type,
  anonymousStruct: Type,
  fitting: Fitting,
): Type | undefined {
  if (anonymousStruct.kind !== 'anonymous' || target.kind !== 'nominal') {
    return undefined;
  }
  const given = new Set(anonymousStruct.fields.map(({ name }) => name));
  return fitting.anonymousStructOf(
    target,
    (field) => given.has(field.name) || !declaresDefault(field),
  );
}

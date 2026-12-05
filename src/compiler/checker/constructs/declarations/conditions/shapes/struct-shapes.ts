/**
 * A struct type read as a shape (proposal 22, Rule 1): what `extends Point` asks, Point's own fields
 * one level deep, each entry `within` its field's type, so a struct storing those fields, with
 * types inside theirs, meets it. Only the fields visible where the condition is written count: a
 * private field of another module isn't read with `.` there. A shared or an extern struct's fields
 * aren't read with `.` at all, so it has no shape.
 */

import type { ModuleId } from '../../../../../program/module-ids.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import { nameableField } from '../../../../surface/fields/checked-keys.ts';
import { conditionOf, shapeOf } from '../../../../types/conditions/condition/index.ts';
import { isStructType } from '../../../../types/traits/fields/struct-keys.ts';
import type { Shape } from '../../../../types/type/conditions/conditions.ts';
import type { Type } from '../../../../types/type/index.ts';

/**
 * The shape struct type `type` converts to, read in `module`; `'handle'` for a shared or an extern
 * struct, undefined for a type that is no struct.
 */
export function structShapeOf(
  checker: CheckerContext,
  module: ModuleId,
  type: Type,
): Shape | 'handle' | undefined {
  const declared = type.kind === 'nominal' ? type.entity.declaration.kind : undefined;
  if (declared === 'SharedStructDeclaration' || declared === 'ExternStructDeclaration') {
    return 'handle';
  }
  if (!isStructType(type)) {
    return undefined;
  }
  const rules = checker.typeRules;
  const entries = (checker.fieldsOf(type) ?? [])
    .filter((field) => nameableField(checker, module, field))
    .map((field) => ({
      field: field.name,
      condition: conditionOf([{ kind: 'within', type: field.type }], rules),
      declared: field.declared && { node: field.declared.node, module: field.declared.module },
    }));
  return shapeOf(entries, undefined, rules);
}

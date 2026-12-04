/**
 * A shape with variables (§4.6, proposal 22 Rule 5): whether a subject is a struct meeting it, an
 * entry asking `exactly` a type that mentions a variable binding it to the field's type.
 *
 * - The entries mentioning no variable are judged as any shape is (`structShortfall`), with the
 *   coinduction, layouts and meets that judgment holds; the binding entries then relate each field
 *   to its pattern (./relations.ts). A binding `[_]` relates every field no entry names.
 * - A subject not known yet decides only a shape it binds nothing through: it meets it where its
 *   own conditions imply it, else whatever it becomes might.
 */

import { shapeOf } from '../../../types/conditions/condition/index.ts';
import { guaranteedBy, typesNamedBy } from '../../../types/conditions/reading/guarantees.ts';
import { awaitsInstantiation } from '../../../types/parts/knowing.ts';
import { unaliased } from '../../../types/parts/spellings.ts';
import { structShortfall } from '../../../types/traits/conditions/shortfalls.ts';
import { isStructType } from '../../../types/traits/fields/struct-keys.ts';
import {
  type Answer,
  everyAsked,
  noAnswer,
  pendingAnswer,
  yesAnswer,
} from '../../../types/type/answers.ts';
import { unfolded } from '../../../types/type/computed-types.ts';
import type { Condition, Shape } from '../../../types/type/conditions.ts';
import type { Type } from '../../../types/type/index.ts';
import { type Matching, mentionsVariable } from './matching.ts';
import { relatesExactly } from './relations.ts';

/** Whether `subject` is a struct meeting `shape`, its binding entries binding (the banner). */
export function meetsShape(matching: Matching, shape: Shape, subject: Type): Answer {
  const { checker } = matching;
  const type = unfolded(unaliased(subject));
  const binding = shape.entries.filter((entry) => bindingPattern(matching, entry.condition));
  const othersPattern =
    shape.others === undefined ? undefined : bindingPattern(matching, shape.others);
  const plain = shapeOf(
    shape.entries.filter((entry) => !binding.includes(entry)),
    othersPattern === undefined ? shape.others : undefined,
    checker.typeRules,
  );
  const plainMet = () => structShortfall(checker, type, plain, matching.meets) === undefined;
  if (awaitsInstantiation(type)) {
    return binding.length === 0 && othersPattern === undefined && plainMet()
      ? yesAnswer
      : pendingAnswer;
  }
  if (!(isStructType(type) && plainMet())) {
    return noAnswer;
  }
  const fields = checker.fieldsOf(type) ?? [];
  const named = new Set(shape.entries.map(({ field }) => field));
  const fieldType = (name: string) => fields.find((field) => field.name === name)?.type;
  return everyAsked([
    ...binding.map(({ field, condition }) => () => {
      const found = fieldType(field);
      const pattern = bindingPattern(matching, condition);
      return found === undefined || pattern === undefined
        ? noAnswer
        : relatesExactly(matching, pattern, found);
    }),
    ...(othersPattern === undefined
      ? []
      : fields
          .filter((field) => !named.has(field.name))
          .map((field) => () => relatesExactly(matching, othersPattern, field.type))),
  ]);
}

/**
 * The type an entry's `condition` asks a field to be exactly, where it mentions a variable it
 * binds; undefined for an entry binding nothing.
 */
function bindingPattern(matching: Matching, condition: Condition): Type | undefined {
  const { exactly } = guaranteedBy(condition);
  return exactly !== undefined &&
    typesNamedBy(condition).some((type) => mentionsVariable(matching, type))
    ? exactly
    : undefined;
}

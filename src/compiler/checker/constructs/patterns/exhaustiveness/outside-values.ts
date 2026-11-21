/**
 * The values a type's layout holds that the type doesn't (proposal 21, Rule 6): a difference's
 * value is laid out as its left side, whose constructors exhaustiveness splits it into, so what its
 * right side takes out covers before any case and is never asked for, wherever the difference
 * stands: the whole subject, a tuple's element, a union's member, a struct's or a variant's field,
 * an array's item. A case only those values reach is ruled out (§11.3), not unreachable.
 *
 * - A right side is shaped within the constructors of the part it takes out of: the whole part,
 *   the members it holds, tuples element by element, the literals of an open type.
 * - A type is read once on each path, by its key, so shaping a recursive one ends, and once shaped
 *   for a subject, its shape is kept (`outsides`).
 */

import { memo } from '../../../../../foundation/structures/memo.ts';
import { constructorsOf } from '../../../types/algebra/constructors-of.ts';
import { isBelow } from '../../../types/algebra/questions.ts';
import { typeKeys } from '../../../types/identity/type-keys.ts';
import { isYes } from '../../../types/type/answers.ts';
import { outerLayoutOf, unfolded } from '../../../types/type/computed-types.ts';
import { membersOf, type Type } from '../../../types/type/index.ts';
import { tupleElements } from '../../../types/type/primitives.ts';
import type { TypeRules } from '../../../types/type/type-rules.ts';
import { arrayElement } from '../../../types/type/well-known.ts';
import { type Analysis, analyze, anyShape, type CaseShape, type Shape } from './exhaustiveness.ts';
import {
  keyedConstructorsOf,
  memberShape,
  type ShapeChecker,
  signatureOf,
  tupleKey,
} from './shapes.ts';

/** `analyze` of `cases` on `subject`, the values outside it covering first (the banner). */
export function analyzedCases(
  checker: ShapeChecker,
  subject: Type,
  cases: readonly CaseShape[],
): Analysis {
  return analyze(signatureOf(checker), subject, cases, (longer) => {
    const byLength = memo(outsides, subject, () => new Map<number, Outside>());
    const shaping = { longer, seen: new Set<string>() };
    return memo(byLength, longer, () => ({ shape: outsideShape(checker, subject, shaping) })).shape;
  });
}

/** What lies outside a subject, once shaped: undefined where nothing does. */
interface Outside {
  readonly shape: Shape | undefined;
}

/** What lies outside each subject, by the length past which its arrays are one constructor. */
const outsides = new WeakMap<Type, Map<number, Outside>>();

/**
 * How far shaping has come: the arrays' length past which they are one, and the keys of the types
 * read, an instance of a generic recursive type being a type built anew wherever it is met.
 */
interface Shaping {
  readonly longer: number;
  readonly seen: ReadonlySet<string>;
}

/** The values of `type`'s layout outside it, as a shape (the banner); undefined for none. */
function outsideShape(checker: ShapeChecker, type: Type, shaping: Shaping): Shape | undefined {
  const value = unfolded(type);
  const read = typeKeys.typeKey(value);
  if (shaping.seen.has(read)) {
    return undefined;
  }
  const inner = { ...shaping, seen: new Set([...shaping.seen, read]) };
  if (value.kind === 'difference') {
    const left = outerLayoutOf(value.of);
    const taken = typeShape(checker.typeRules, value.minus, left);
    return eitherOf([taken, outsideShape(checker, left, inner)].filter(isShape));
  }
  const items = arrayElement(checker, value);
  if (items !== undefined) {
    const item = outsideShape(checker, items, inner);
    const before = (count: number) => Array.from({ length: count }, () => anyShape);
    return item === undefined
      ? undefined
      : eitherOf(
          before(shaping.longer).map((_, at) => ({
            kind: 'array',
            prefix: [...before(at), item],
            suffix: [],
            hasRest: true,
          })),
        );
  }
  return eitherOf(
    (keyedConstructorsOf(checker.typeRules, value) ?? []).flatMap(({ key, arguments: parts }) =>
      parts.flatMap((part, at) => {
        const inside = outsideShape(checker, part, inner);
        return inside === undefined
          ? []
          : [
              {
                kind: 'constructor',
                key,
                arguments: parts.map((_, j) => (j === at ? inside : anyShape)),
              },
            ];
      }),
    ),
  );
}

/**
 * A shape covering the values of `type` within a part of type `part`, by the constructors `part`
 * splits into: the whole part, the members of it `type` holds, the tuples of its size `type` holds
 * element by element, or the literals of an open type; undefined where it covers none so.
 */
function typeShape(rules: TypeRules, type: Type, part: Type): Shape | undefined {
  if (isYes(isBelow(part, type, rules))) {
    return anyShape;
  }
  const split = constructorsOf(part, rules);
  switch (split.kind) {
    case 'members':
      return eitherOf(
        split.members
          .filter((member) => isYes(isBelow(member, type, rules)))
          .map((member) => memberShape(member, anyShape)),
      );
    case 'open':
      return eitherOf(
        membersOf(type)
          .filter((member) => member.kind === 'literal')
          .map((member) => memberShape(member, anyShape)),
      );
    case 'tuple':
      return eitherOf(
        membersOf(type).flatMap((member) => {
          const items = tupleElements(member);
          const shapes = (items?.length === split.items.length ? items : []).map((item, index) =>
            typeShape(rules, item, split.items[index] ?? item),
          );
          return items !== undefined && shapes.length === items.length && shapes.every(isShape)
            ? [{ kind: 'constructor', key: tupleKey, arguments: shapes }]
            : [];
        }),
      );
    default:
      return undefined;
  }
}

/** Whether `shape` is one, not undefined. */
function isShape(shape: Shape | undefined): shape is Shape {
  return shape !== undefined;
}

/** One of `shapes`, or undefined for none. */
function eitherOf(shapes: readonly Shape[]): Shape | undefined {
  const [only] = shapes;
  return shapes.length > 1 ? { kind: 'or', alternatives: shapes } : only;
}

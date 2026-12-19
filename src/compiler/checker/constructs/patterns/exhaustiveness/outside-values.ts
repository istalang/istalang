/**
 * The values a type's layout holds that the type doesn't (proposal 21, Rule 6): a difference's
 * value is laid out as its left side, whose constructors exhaustiveness splits it into, so what its
 * right side takes out covers before any case and is never asked for, wherever the difference
 * stands: the whole subject, a tuple's element, a union's member, a struct's or a variant's field,
 * an array's item. A case only those values reach is ruled out (§11.3), not unreachable.
 *
 * - A right side takes out of its part what the algebra says it takes by the part's constructors
 *   (constructors-of.ts `constructorsTaken`), the rule a pattern's type takes by too
 *   (walk/taking/takes.ts): the whole part, the members it holds, tuples element by element, the
 *   values of an open type a test tells apart.
 * - A type is read once on each path, by its key, so shaping a recursive one ends. Its declarations
 *   are read through the checker, which records each read in the entry asking, so nothing is kept
 *   apart from them.
 * - An enum's value its tests left some variants alone (`possible`, proposal 19 Rule 3) holds no
 *   value of the others, which cover first alike (variant-evidence.ts).
 */

import type { Variants } from '../../../contexts/narrowing-facts.ts';
import { typeKeys } from '../../../types/identity/type-keys/index.ts';
import type { Type } from '../../../types/type/index.ts';
import { laidOutThrough, unfolded } from '../../../types/type/recursive-types.ts';
import { arrayElement } from '../../../types/type/well-known.ts';
import { type Analysis, analyze, type CaseShape } from './exhaustiveness.ts';
import { anyShape, eitherOf, isNothing, nothingShape, type Shape } from './shape-forms.ts';
import { keyedConstructorsOf, type ShapeChecker, selectedShape, signatureOf } from './shapes.ts';
import { ruledOutShape } from './variant-evidence.ts';

/**
 * `analyze` of `cases` on `subject`, the values outside it covering first, and those of the
 * variants outside `possible` where tests left the subject only those (the banner).
 */
export function analyzedCases(
  checker: ShapeChecker,
  subject: Type,
  cases: readonly CaseShape[],
  possible?: Variants,
): Analysis {
  const ruledOut =
    possible === undefined ? [] : [ruledOutShape(checker.typeRules, subject, possible)];
  return analyze(signatureOf(checker), subject, cases, (longer) =>
    eitherOf([outsideShape(checker, subject, { longer, seen: new Set() }), ...ruledOut]),
  );
}

/**
 * How far shaping has come: the arrays' length past which they are one, and the keys of the types
 * read, an instance of a generic recursive type being a type built anew wherever it is met.
 */
interface Shaping {
  readonly longer: number;
  readonly seen: ReadonlySet<string>;
}

/** The values of `type`'s layout outside it, as a shape (the banner). */
function outsideShape(checker: ShapeChecker, type: Type, shaping: Shaping): Shape {
  const value = unfolded(type);
  const read = typeKeys.typeKey(value);
  if (shaping.seen.has(read)) {
    return nothingShape;
  }
  const inner = { ...shaping, seen: new Set([...shaping.seen, read]) };
  if (value.kind === 'difference') {
    const { laidOut, takenOut } = laidOutThrough(value);
    return eitherOf([
      ...takenOut.map((minus) => selectedShape(checker.typeRules, laidOut, minus) ?? nothingShape),
      outsideShape(checker, laidOut, inner),
    ]);
  }
  const items = arrayElement(checker, value);
  if (items !== undefined) {
    const item = outsideShape(checker, items, inner);
    const before = (count: number) => Array.from({ length: count }, () => anyShape);
    return isNothing(item)
      ? nothingShape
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
        return isNothing(inside)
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

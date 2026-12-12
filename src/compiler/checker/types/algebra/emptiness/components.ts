/**
 * Emptiness per component of structured values (proposal 21, Rule 1): products, nominal types and
 * function types, each asking its parts' questions inside the question asking it (`Question`).
 *
 * - A product (a tuple by its arity, an anonymous struct by its fields) is a set of item tuples,
 *   its items covariant (../../type/form-variance.ts): its values without a negative product's are
 *   those differing from it at some item, one branch per item (CDuce's decomposition).
 * - A nominal or function value has one type, its own, and is a value of every type above it. So a
 *   clause of instances (or function types) holds the values below each of them, the instance their
 *   meet stands for, and a negative removes them all exactly where that meet is below it. Instances
 *   relate position by position as their declaration's variance says (`varianceOf`), function types
 *   as the per-form table does; neither lists its positions here.
 * - A nominal type is empty where its required parts are (Rule 8): a struct where a field is, an
 *   enum where every variant has a field that is; an extern type never, whatever its arguments.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import {
  type Answer,
  budgetAnswer,
  everyAnswer,
  everyAsked,
  mustHold,
  negatedAnswer,
  noAnswer,
  someAnswer,
  someAsked,
  yesAnswer,
} from '../../type/answers.ts';
import {
  argumentVariances,
  childVariances,
  type FormVariance,
  type StructuralForm,
  sameArity,
} from '../../type/form-variance.ts';
import { passesWithin, sharedWords } from '../../type/functions/passing.ts';
import type { FunctionType, NominalType, Type } from '../../type/index.ts';
import { isPrimitive } from '../../type/primitives.ts';
import { typeChildren } from '../../type/type-children.ts';
import type { NominalParts } from '../../type/type-rules.ts';
import type { Question } from './emptiness.ts';

/** One item of a product clause: the types its values are of, and those they are of none of. */
interface Item {
  readonly pos: readonly Type[];
  readonly neg: readonly Type[];
}

/** Whether products of one component, but those of `neg`, hold no value (the banner). */
export function productEmpty(question: Question, pos: readonly Type[], neg: readonly Type[]) {
  const [first] = pos as readonly StructuralForm[];
  if (first === undefined) {
    return noAnswer;
  }
  if (childVariances(first).some((variance) => variance.kind !== 'covariant')) {
    unreachable('A product splits by items only where every item is covariant.');
  }
  const items = typeChildren(first).map(
    (_, index): Item => ({ pos: pos.map((atom) => typeChildren(atom)[index] as Type), neg: [] }),
  );
  return productSplit(question, items, neg.map(typeChildren));
}

/**
 * Whether the products `items` describe, but `negatives`' item tuples, hold no value. A negative
 * sharing no value with them at some item removes none of theirs, so it splits nothing. One that
 * does leaves the values differing from it at some first item: one branch per item, the items
 * before it inside the negative's, so no value is walked twice.
 */
function productSplit(
  question: Question,
  items: readonly Item[],
  negatives: readonly (readonly Type[])[],
): Answer {
  if (question.spent()) {
    return budgetAnswer;
  }
  const misses = (each: readonly Type[]) =>
    mustHold(
      someAnswer(items.entries(), ([index, item]) =>
        question.nested([...item.pos, each[index] as Type], item.neg),
      ),
      'fails',
    );
  return someAsked([
    () => someAnswer(items, (item) => question.nested(item.pos, item.neg)),
    () => {
      // Each branch narrows its items, so the negatives sharing values with them dwindle as the
      // split goes down, and each is asked once per branch rather than once per branch below.
      const [negative, ...rest] = negatives.filter((each) => !misses(each));
      return negative === undefined
        ? noAnswer
        : everyAnswer(items.keys(), (index) =>
            productSplit(
              question,
              items.map((item, at) => {
                if (at < index) {
                  return { pos: [...item.pos, negative[at] as Type], neg: item.neg };
                }
                return at === index
                  ? { pos: item.pos, neg: [...item.neg, negative[index] as Type] }
                  : item;
              }),
              rest,
            ),
          );
    },
  ]);
}

/** Whether instances of one nominal declaration, but those below one of `neg`, hold no value. */
export function nominalEmpty(question: Question, pos: readonly Type[], neg: readonly Type[]) {
  const instances = pos as readonly NominalType[];
  const [first] = instances;
  if (first === undefined) {
    return noAnswer;
  }
  // Read only where instances are compared: one instance alone is empty by its parts, which a
  // union built while its declaration's variance is derived asks.
  const variances = () => argumentVariances(first, question.rules);
  return someAsked([
    () =>
      instances.length > 1 ? negatedAnswer(alike(question, variances(), instances)) : noAnswer,
    () => partsEmpty(question, instances.map(question.rules.partsOf)),
    () =>
      someAnswer(neg as readonly NominalType[], (upper) =>
        meetBelow(question, variances(), instances, upper),
      ),
  ]);
}

/**
 * Whether `lowers`, of one arity, agree at each position whose variance relates only the same set:
 * where they don't, their meet is empty.
 */
function alike(
  question: Question,
  variances: readonly FormVariance[],
  lowers: readonly Type[],
): Answer {
  const [first] = lowers;
  return everyAnswer(variances.entries(), ([index, variance]) => {
    const children = lowers.map((lower) => typeChildren(lower)[index] as Type);
    // A future of `Never` is one of every future of its kind: its meet with one is itself.
    const valued =
      variance.kind === 'futureValue'
        ? children.filter((child) => !isPrimitive(child, 'Never'))
        : children;
    const [reference] = valued;
    return (variance.kind === 'same' || variance.kind === 'futureValue') &&
      first !== undefined &&
      reference !== undefined
      ? related(question.nested, same, valued, reference)
      : yesAnswer;
  });
}

/** Whether the meet of instances whose parts are `parts`, all of one declaration, is empty. */
function partsEmpty(question: Question, parts: readonly NominalParts[]): Answer {
  const [first] = parts;
  const together = (pick: (each: NominalParts) => Type | undefined): Answer =>
    question.nested(
      parts.flatMap((each) => pick(each) ?? []),
      [],
    );
  switch (first?.kind) {
    case 'fields':
      return someAnswer(first.fields.keys(), (field) =>
        together((each) => (each.kind === 'fields' ? each.fields[field] : undefined)),
      );
    case 'variants':
      return everyAnswer(first.variants.entries(), ([variant, { fields }]) =>
        someAnswer(fields.keys(), (field) =>
          together((each) =>
            each.kind === 'variants' ? each.variants[variant]?.fields[field] : undefined,
          ),
        ),
      );
    default:
      return noAnswer;
  }
}

/**
 * Whether function types of one arity, but those below one of `neg`, hold no value. Words never
 * part them: their meet writes what all allow.
 */
export function functionEmpty(question: Question, pos: readonly Type[], neg: readonly Type[]) {
  const functions = pos as readonly FunctionType[];
  const [first] = functions;
  if (first === undefined) {
    return noAnswer;
  }
  if (functions.some((each) => !sameArity(each, first))) {
    return yesAnswer;
  }
  return someAnswer(
    (neg as readonly FunctionType[]).filter(
      (upper) => sameArity(upper, first) && meetWordsWithin(functions, upper),
    ),
    (upper) => meetBelow(question, childVariances(upper), functions, upper),
  );
}

/**
 * Whether the meet of `functions`, of `upper`'s arity, writes no word `upper` doesn't: at each
 * by-value position the meet allows only what every one of them allows (type/functions/passing.ts).
 */
function meetWordsWithin(functions: readonly FunctionType[], upper: FunctionType): boolean {
  return upper.parameters.every((slot, index) => {
    const passings = functions.flatMap(({ parameters }) => {
      const passing = parameters[index]?.passing;
      return passing?.kind === 'value' ? [passing] : [];
    });
    return passings.length === 0 || passesWithin(sharedWords(passings), slot.passing);
  });
}

/**
 * Whether the meet of `lowers`, of `upper`'s arity, is below `upper`, the types each is built from
 * related at each position as `variances` says.
 */
function meetBelow(
  question: Question,
  variances: readonly FormVariance[],
  lowers: readonly Type[],
  upper: Type,
): Answer {
  const uppers = typeChildren(upper);
  return everyAsked(
    variances.map(
      (variance, index) => () =>
        related(
          question.nested,
          variance,
          lowers.map((lower) => typeChildren(lower)[index] as Type),
          uppers[index] as Type,
        ),
    ),
  );
}

/**
 * Whether the meet of `lowers` relates to `upper` at a position of `variance`, emptiness asked by
 * `nested`: inside a question, or as a question of its own.
 */
export function related(
  nested: Question['nested'],
  variance: FormVariance,
  lowers: readonly Type[],
  upper: Type,
): Answer {
  switch (variance.kind) {
    case 'covariant':
      return nested(lowers, [upper]);
    case 'contravariant':
      return nested([upper], lowers);
    case 'futureValue':
      return lowers.some((lower) => isPrimitive(lower, 'Never'))
        ? yesAnswer
        : related(nested, same, lowers, upper);
    default:
      return everyAnswer(lowers, (lower) =>
        everyAsked([() => nested([lower], [upper]), () => nested([upper], [lower])]),
      );
  }
}

/** A position relating only the same set. */
const same: FormVariance = { kind: 'same' };

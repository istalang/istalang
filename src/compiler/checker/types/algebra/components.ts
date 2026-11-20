/**
 * Emptiness per component of structured values (proposal 21, Rule 1): products, nominal types and
 * function types, each asking its parts' questions inside the question asking it (`Question`).
 *
 * - A product (a tuple by its arity, a shape by its fields) is a set of item tuples, its items
 *   covariant (../type/form-variance.ts `item`): its values without a negative product's are those
 *   differing from it at some item, one branch per item (CDuce's decomposition).
 * - A nominal or function value has one type, its own, and is a value of every type above it. So a
 *   clause of instances (or function types) holds the values below each of them, the instance their
 *   meet stands for, and a negative removes them all exactly where that meet is below it. Instances
 *   order by their declaration's variance (`varianceOf`), an invariant argument by equivalence;
 *   function types by the per-form table, parameters reversed.
 * - A nominal type is empty where its required parts are (Rule 8): a struct where a field is, an
 *   enum where every variant has a field that is; an extern type never, whatever its arguments.
 */

import { sameNormalForm } from '../identity/identity.ts';
import {
  type Answer,
  answerFor,
  everyAnswer,
  negatedAnswer,
  noAnswer,
  someAnswer,
  yesAnswer,
} from '../type/answers.ts';
import { argumentVariance, type FormVariance, formVariance } from '../type/form-variance.ts';
import type { FunctionType, NominalType, Type } from '../type/index.ts';
import { qualifierMeet } from '../type/mark-orders.ts';
import type { NominalParts } from '../type/type-rules.ts';
import type { Question } from './algebra-rules.ts';

/** One item of a product clause: the types its values are of, and those they are of none of. */
interface Item {
  readonly pos: readonly Type[];
  readonly neg: readonly Type[];
}

/** Whether products of one component, but those of `neg`, hold no value (the banner). */
export function productEmpty(question: Question, pos: readonly Type[], neg: readonly Type[]) {
  const items = (pos[0] === undefined ? [] : itemsOf(pos[0])).map(
    (_, index): Item => ({ pos: pos.map((atom) => itemsOf(atom)[index] as Type), neg: [] }),
  );
  return productSplit(question, items, neg.map(itemsOf));
}

/** The item types of a tuple or a shape. */
function itemsOf(atom: Type): readonly Type[] {
  switch (atom.kind) {
    case 'tuple':
      return atom.elements;
    case 'anonymous':
      return atom.fields.map((field) => field.type);
    default:
      return [];
  }
}

/** Whether the products `items` describe, but `negatives`' item tuples, hold no value. */
function productSplit(
  question: Question,
  items: readonly Item[],
  negatives: readonly (readonly Type[])[],
): Answer {
  return someAnswer<() => Answer>(
    [
      () => someAnswer(items, (item) => question.nested(item.pos, item.neg)),
      () => {
        const [first, ...rest] = negatives;
        if (first === undefined) {
          return noAnswer;
        }
        return everyAnswer(items.keys(), (index) =>
          productSplit(
            question,
            items.map((item, at) =>
              at === index ? { pos: item.pos, neg: [...item.neg, first[index] as Type] } : item,
            ),
            rest,
          ),
        );
      },
    ],
    (decide) => decide(),
  );
}

/** Whether instances of one nominal declaration, but those below one of `neg`, hold no value. */
export function nominalEmpty(question: Question, pos: readonly Type[], neg: readonly Type[]) {
  const instances = pos as readonly NominalType[];
  const [first] = instances;
  if (first === undefined) {
    return noAnswer;
  }
  const variances = question.rules.varianceOf(first.entity.declaration);
  const positions = first.arguments.map((_, index) => ({
    variance: argumentVariance(variances[index]),
    lowers: instances.map((instance) => instance.arguments[index] as Type),
  }));
  return someAnswer<() => Answer>(
    [
      () =>
        negatedAnswer(
          everyAnswer(
            positions.filter(({ variance }) => variance.kind === 'same'),
            ({ variance, lowers }) => related(question, variance, lowers, lowers[0] as Type),
          ),
        ),
      () => partsEmpty(question, instances.map(question.rules.partsOf)),
      () =>
        someAnswer(neg as readonly NominalType[], (upper) =>
          everyAnswer(positions.keys(), (index) => {
            const { variance, lowers } = positions[index] as (typeof positions)[number];
            return related(question, variance, lowers, upper.arguments[index] as Type);
          }),
        ),
    ],
    (decide) => decide(),
  );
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

/** Whether function types of one arity, but those below one of `neg`, hold no value. */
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
    (neg as readonly FunctionType[]).filter((upper) => sameArity(upper, first)),
    (upper) => functionBelow(question, functions, upper),
  );
}

/**
 * Whether two function types take their parameters alike (../type/form-variance.ts `passing`,
 * `arity`): as many, each by reference or by value alike, a pack ending both or neither.
 */
function sameArity(first: FunctionType, second: FunctionType): boolean {
  return (
    first.parameters.length === second.parameters.length &&
    first.parameters.every(
      (parameter, index) => parameter.reference === second.parameters[index]?.reference,
    ) &&
    (first.pack === undefined) === (second.pack === undefined)
  );
}

/** Whether the meet of `lowers`, function types of `upper`'s arity, is below `upper`. */
function functionBelow(
  question: Question,
  lowers: readonly FunctionType[],
  upper: FunctionType,
): Answer {
  const at =
    (variance: FormVariance, pick: (each: FunctionType) => Type | undefined) => (): Answer => {
      const target = pick(upper);
      return target === undefined
        ? yesAnswer
        : related(
            question,
            variance,
            lowers.map((each) => pick(each) ?? target),
            target,
          );
    };
  return everyAnswer<() => Answer>(
    [
      ...upper.parameters.map((_, index) =>
        at(formVariance.parameter, (each) => each.parameters[index]?.type),
      ),
      at(formVariance.pack, (each) => each.pack),
      at(formVariance.result, (each) => each.result),
      at(formVariance.mark, (each) => each.mark),
      at(formVariance.send, (each) => each.send),
    ],
    (decide) => decide(),
  );
}

/** Whether the meet of `lowers` relates to `upper` at a position of `variance`. */
function related(
  question: Question,
  variance: FormVariance,
  lowers: readonly Type[],
  upper: Type,
): Answer {
  switch (variance.kind) {
    case 'covariant':
      return question.nested(lowers, [upper]);
    case 'contravariant':
      return question.nested([upper], lowers);
    case 'ordered':
      return answerFor(
        variance.order.below(
          qualifierMeet(variance.order, lowers, sameNormalForm),
          upper,
          sameNormalForm,
        ),
      );
    default:
      return everyAnswer(lowers, (lower) =>
        everyAnswer([false, true], (back) =>
          back ? question.nested([upper], [lower]) : question.nested([lower], [upper]),
        ),
      );
  }
}

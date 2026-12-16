/**
 * Array and map literals in a constraint scope (design.md §4,
 * wiring/body/scopes/constraint-scope/index.ts), where nothing tells them their type: an
 * `Array<T>`, or a `Map<K, V>`, whose type parameters their items bound, as a call of the prelude's
 * `Array` or `Map` would, so `items([Item{value: "s"}])` as an `Options<"s" | "m">` builds an
 * `Array<Item<"s" | "m">>`. Their items are checked in the scope too, and items that agree on no
 * one type still settle on a type the call's parameter gives, as `take([t(), "a"])` does for a
 * `Json` one.
 *
 * Once its system settles, a literal's items agree on what its type parameters settled to, as they
 * would on the types expected of them (literals.ts), each fitted to them. Where nothing settles a
 * parameter, they agree on what the literal goes into, its destination: the type expected of it,
 * else what a call chosen to take it takes there (`Scopes.destine`), as an item of a literal
 * checked against an expected type is (literals.ts), so the item that doesn't fit is the error
 * where it stands. Only with none, they agree on their own, which reports what disagrees. The
 * destination's bound on the literal's variable can't say it: an item refusing it refuses the bound
 * (inference/system/bounding/binding.ts), and the match then holds by converting the items.
 */

import type { WellKnownDeclaration } from '../../../../../foundation/language/well-known/index.ts';
import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import type { GenericDeclaration, TypeBinder } from '../../../../syntax/declarations/binders.ts';
import { typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import type { ArrayLiteral, MapLiteral } from '../../../../syntax/expressions/collections.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { collectionTarget } from '../../../types/fitting/expected.ts';
import { holdsEach, joinOf } from '../../../types/fitting/join.ts';
import { completeInference, settlingOf } from '../../../types/inference/complete.ts';
import { Inference } from '../../../types/inference/infer.ts';
import type { Settling } from '../../../types/inference/settling/settle.ts';
import { expectationIn } from '../../../types/inference/system-reading.ts';
import { mentionsError } from '../../../types/parts/type-parts.ts';
import type { LiteralType, OpenKey, Type } from '../../../types/type/index.ts';
import { parameterType } from '../../../types/type/index.ts';
import { neverType } from '../../../types/type/primitives.ts';
import { arrayOf, wellKnownOf } from '../../../types/type/well-known.ts';
import { writtenLiteral } from '../../../types/written/written-literals.ts';
import { type Produced, producedBy } from '../../agreement/agreement.ts';
import { type Agreeing, agreedDefault } from '../../agreement/open-agreement.ts';
import { agreeOn } from './collections.ts';
import {
  agreedElement,
  checkArrayLiteral,
  checkMapLiteral,
  type SpreadPairs,
  settleMapSpread,
  spreadItems,
  spreadPairs,
} from './literals.ts';

/**
 * An item a literal's parameter is matched against: what it produced, as a literal if written, and
 * its node when it is one.
 */
interface Item {
  readonly produced: Produced;
  readonly literal: LiteralType | undefined;
  readonly node?: Expression | undefined;
}

/**
 * An array literal: a generic one of the current constraint scope where it joins one, as for an
 * argument whose parameter is still to be chosen; else decided by where it goes (literals.ts),
 * which the scope protocol checks with no scope current (wiring/body/scopes/scope-protocol.ts), so
 * its items settle on their own.
 */
export function checkArray(
  context: BodyContext,
  node: ArrayLiteral,
  expected: Type | undefined,
): Type {
  return context.scopes.isOpen
    ? checkJoiningArray(context, node, expected)
    : checkArrayLiteral(context, node, expected);
}

/** A map literal, as `checkArray` checks an array literal. */
export function checkMap(context: BodyContext, node: MapLiteral, expected: Type | undefined): Type {
  return context.scopes.isOpen
    ? checkJoiningMap(context, node, expected)
    : checkMapLiteral(context, node, expected);
}

/** The collection literal joining a scope: its declaration, its node, and the type expected of it. */
interface JoiningCollection {
  readonly declaration: WellKnownDeclaration;
  readonly node: ArrayLiteral | MapLiteral;
  readonly expected: Type | undefined;
}

/** An array literal joining the current scope: an `Array<T>` its elements bound. */
function checkJoiningArray(
  context: BodyContext,
  node: ArrayLiteral,
  expected: Type | undefined,
): Type {
  const elements = node.elements.map((element) =>
    element.kind === 'Spread'
      ? { produced: spreadItems(context, element, undefined), literal: undefined }
      : joinedItem(context, element),
  );
  return joinedCollection(
    context,
    { declaration: wellKnown.array, node, expected },
    [elements],
    ([produced = []], [item] = []) =>
      arrayOf(context.checker, agreedElement(context, node.elements, produced, item)),
  );
}

/** A map literal joining the current scope: a `Map<K, V>` its keys and values bound. */
function checkJoiningMap(context: BodyContext, node: MapLiteral, expected: Type | undefined): Type {
  const keys: Item[] = [];
  const values: Item[] = [];
  // Each spread with the position its pairs take among the keys and values.
  const spreads: { readonly pairs: SpreadPairs; readonly index: number }[] = [];
  for (const entry of node.entries) {
    if (entry.kind === 'MapEntry') {
      keys.push(joinedItem(context, entry.key));
      values.push(joinedItem(context, entry.value));
    } else if (entry.kind === 'Spread') {
      const pairs = spreadPairs(context, entry, undefined);
      spreads.push({ pairs, index: keys.length });
      keys.push({
        produced: { type: pairs.key, span: entry.span, site: undefined },
        literal: undefined,
      });
      values.push({
        produced: { type: pairs.value, span: entry.span, site: undefined },
        literal: undefined,
      });
    }
  }
  return joinedCollection(
    context,
    { declaration: wellKnown.map, node, expected },
    [keys, values],
    ([producedKeys = [], producedValues = []], settled) => {
      const [expectedKey, expectedValue] = settled ?? [];
      const key = agreeOn(context, producedKeys, expectedKey, 'key') ?? expectedKey ?? neverType;
      const value =
        agreeOn(context, producedValues, expectedValue, 'value') ?? expectedValue ?? neverType;
      // A spread's pairs are settled as solved, as the keys and values are.
      for (const { pairs, index } of spreads) {
        const solved = {
          ...pairs,
          key: producedKeys[index]?.type ?? pairs.key,
          value: producedValues[index]?.type ?? pairs.value,
        };
        settleMapSpread(context, solved, { key, value, isExpected: settled !== undefined });
      }
      return wellKnownOf(context.checker, wellKnown.map, [key, value]);
    },
  );
}

/** `node`, an item, checked in the literal's scope. */
function joinedItem(context: BodyContext, node: Expression): Item {
  const literal = writtenLiteral(unparenthesized(node));
  // A literal is matched as one by the literal's parameter (§4.3), so it needs no variable of its own.
  const type = literal === undefined ? context.expression(node) : context.settled(node);
  return { produced: producedBy(context, node, type), literal, node };
}

/**
 * What a literal's items, as produced by type parameter, agree on: the types `settled` gives each
 * parameter, or their own where nothing settled them.
 */
type Agreement = (
  produced: readonly (readonly Produced[])[],
  settled?: readonly (Type | undefined)[],
) => Type;

/**
 * The literal `collection` is, its declaration's type parameters matched against its `items`, by
 * type parameter: its type, open until its scope settles; then what its items `agree` on.
 */
function joinedCollection(
  context: BodyContext,
  { declaration, node, expected }: JoiningCollection,
  items: readonly (readonly Item[])[],
  agree: Agreement,
): Type {
  const { checker } = context;
  const generic = checker.wellKnownType(declaration);
  const owner: GenericDeclaration | undefined =
    generic?.kind === 'nominal' ? generic.entity.declaration : undefined;
  const parameters: readonly TypeBinder[] =
    owner === undefined ? [] : typeParametersOf(owner.typeParameters);
  if (owner === undefined || parameters.length !== items.length) {
    return agree(items.map((each) => each.map(({ produced }) => produced)));
  }
  const inference = new Inference(parameters, checker.fitting, undefined, {
    site: { kind: 'at', node },
  });
  context.scopes.commit(inference);
  for (const [index, parameter] of parameters.entries()) {
    const declared = parameterType(parameter);
    const parameterItems = items[index] ?? [];
    const isApart = agreeOnNone(context, parameterItems);
    for (const { produced, literal } of parameterItems) {
      if (isApart) {
        inference.matchApart(declared, produced.type);
      } else {
        inference.matchArgument(declared, { ...produced, literal });
      }
    }
  }
  const settling = itemsSettling(checker, parameters, items);
  let destination = expected;
  return context.scopes.join({
    node,
    inference,
    type: inference.open(wellKnownOf(checker, declaration, parameters.map(parameterType))),
    settling,
    destined: (type) => {
      destination = type;
    },
    complete: () => {
      const completion = completeInference(checker, parameters, inference, settling);
      const settled = completion.kind === 'complete' ? completion.typeArguments : undefined;
      const produced = items.map((each, index) =>
        each.map((item) => ({
          ...item.produced,
          type: settledItem(context, item, settled?.[index], inference),
        })),
      );
      // What they go into decides where it bounded them; else its destination does, and only with
      // none they agree on their own, which reports an item that disagrees as such.
      const destined = destinedArguments(checker, destination, inference);
      const taken = parameters.map((parameter, index) =>
        expectationIn(inference.open(parameterType(parameter)), inference.reading) !== undefined ||
        (settled?.[index] !== undefined &&
          holdsEach(settled[index], produced[index] ?? [], checker))
          ? settled?.[index]
          : destined?.[index],
      );
      return agree(produced, settled === undefined && destined === undefined ? undefined : taken);
    },
  });
}

/**
 * The type arguments `destination`, solved, asks of the literal: an array's item, a map's key and
 * value, as a literal checked against it reads them (literals.ts); none for any other, nor where
 * it solved to the error type, as a parameter its call couldn't infer: that says nothing of where
 * the items go, so they agree on their own, reporting what disagrees.
 */
function destinedArguments(
  checker: CheckerContext,
  destination: Type | undefined,
  inference: Inference,
): readonly Type[] | undefined {
  const solved = destination === undefined ? undefined : inference.solved(destination);
  const target =
    solved === undefined || mentionsError(solved) ? undefined : collectionTarget(checker, solved);
  switch (target?.kind) {
    case 'array':
      return [target.item];
    case 'map':
      return target.arguments;
    default:
      return undefined;
  }
}

/**
 * What `item` produced once its literal's system settled: a literal written in place checked again
 * against what its parameter settled to, recording its literal type where that holds one (§4.3);
 * anything else as solved.
 */
function settledItem(
  context: BodyContext,
  { produced, literal, node }: Item,
  settled: Type | undefined,
  inference: Inference,
): Type {
  return literal !== undefined && settled !== undefined && node !== undefined
    ? context.expression(node, settled)
    : inference.solved(produced.type);
}

/**
 * Whether `items`, each of a type of its own, agree on no one type (types/fitting/join.ts),
 * so a literal of them bounds only its own type parameter, which settles on what it goes into
 * (design.md §4): `[1, "a"]` where a `Json` is expected.
 */
function agreeOnNone(context: BodyContext, items: readonly Item[]): boolean {
  const types = items.map(({ produced }) => produced.type);
  return (
    types.length > 1 &&
    !types.some((type) => context.scopes.holds(type)) &&
    joinOf(
      items.map(({ produced }) => produced),
      context.checker,
    ) === undefined
  );
}

/**
 * How a collection literal's type parameters settle: as its declaration says, and where settling's
 * own rules can't decide one, as its items agree on it (agreement.ts).
 */
function itemsSettling(
  checker: CheckerContext,
  parameters: readonly TypeBinder[],
  items: readonly (readonly Item[])[],
): Settling {
  const declared = settlingOf(checker, parameters);
  const agreeing = new Map<OpenKey, Agreeing>(
    parameters.map((parameter, index) => [
      parameter,
      agreedDefault(
        checker,
        (items[index] ?? []).map(({ produced }) => produced),
      ),
    ]),
  );
  return {
    ...declared,
    defaultOf: (key, settled) => declared.defaultOf(key, settled) ?? agreeing.get(key)?.(settled),
  };
}

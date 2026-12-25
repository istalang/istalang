/**
 * A destructuring assignment guides fresh values before they materialize (§3.4, §4.5).
 * A tuple supplies positions and an anonymous literal supplies named fields. Unmentioned fields,
 * discards and dynamic-key targets infer their own representation. The latter also retain the
 * authored producer until the selected field is known. A stored aggregate supplies only its type.
 */

import { freshStructItems } from '../../../syntax/expressions/indented-values/forms.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../syntax/expressions/index.ts';
import { itemValue } from '../../../syntax/expressions/structs/index.ts';
import type { Assignment } from '../../../syntax/statements/index.ts';
import {
  type Destructuring,
  destructuringOf,
  isUnnamedTarget,
} from '../../../syntax/statements/targets.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { EndElement } from '../../contexts/body/unit-records.ts';
import type { Type } from '../../types/type/index.ts';
import { tupleType } from '../../types/type/tuples.ts';
import { anonymousStructPlaceholder, placeholderOf } from '../agreement/placeholders.ts';

/** A place of a type its value must fit, or an element the value chooses what writes. */
type Place =
  | {
      readonly kind: 'place';
      readonly type: Type;
      readonly keyedFields: readonly Type[] | undefined;
    }
  | { readonly kind: 'undecided'; readonly element: EndElement };

export type PreparedTarget =
  | (Place & {
      readonly node: Expression;
      /** A scalar RHS takes its fit at the write. A dynamic key takes the fit for its selected field. */
      readonly source: Expression | undefined;
    })
  | { readonly kind: 'unnamed'; readonly node: Expression }
  | {
      readonly kind: 'destructuring';
      readonly node: Expression;
      readonly destructuring: Destructuring<PreparedTarget>;
    };

function fieldsWrittenIn(
  source: Expression | undefined,
): ReadonlyMap<string, Expression> | undefined {
  const items = source === undefined ? undefined : freshStructItems(source);
  if (items === undefined || items.some((item) => item.kind === 'Spread')) {
    return undefined;
  }
  return new Map(
    items.flatMap((item) =>
      item.kind === 'FieldInitializer' ? [[item.name.text, itemValue(item)] as const] : [],
    ),
  );
}

function tupleParts(source: Expression | undefined): readonly Expression[] {
  const literal = source === undefined ? undefined : unparenthesized(source);
  return literal?.kind === 'Tuple' ? literal.elements : [];
}

/** The targets of `assignment`, each as `place` finds it, beside what its value gives it. */
export function preparedTargets(
  assignment: Assignment,
  place: (node: Expression) => Place,
): readonly PreparedTarget[] {
  const { value } = assignment;
  function prepare(node: Expression, source: Expression | undefined): PreparedTarget {
    const target = destructuringOf(node);
    if (target?.kind === 'tuple') {
      return {
        kind: 'destructuring',
        node,
        destructuring: { ...target, elements: prepareTuple(target.elements, source) },
      };
    }
    if (target?.kind === 'struct') {
      const fields = fieldsWrittenIn(source);
      const items = target.items.map((item) => {
        const name = fieldName(item.name?.text, fields);
        return {
          ...item,
          target: prepare(item.target, name === undefined ? undefined : fields?.get(name)),
        };
      });
      return { kind: 'destructuring', node, destructuring: { ...target, items } };
    }
    const bare = unparenthesized(node);
    return isUnnamedTarget(bare)
      ? { kind: 'unnamed', node: bare }
      : { node: bare, source, ...place(bare) };
  }
  function prepareTuple(nodes: readonly Expression[], source: Expression | undefined) {
    const elements = tupleParts(source);
    return nodes.map((node, index) => prepare(node, elements[index]));
  }
  const [only] = assignment.targets;
  return only !== undefined && assignment.targets.length === 1
    ? [prepare(only, value)]
    : prepareTuple(assignment.targets, value);
}

/** The type of the value assigned to `targets`, checked guided by them. */
export function assignedValue(
  context: BodyContext,
  value: Expression,
  targets: readonly PreparedTarget[],
): Type {
  const [single, ...others] = targets;
  const only = others.length === 0 ? single : undefined;
  if (only !== undefined && only.kind !== 'destructuring') {
    return context.expression(value, fixedDestination(only));
  }
  return context.scopes.inOpenScope(() =>
    context.expression(
      value,
      only === undefined ? tupleGuide(context, targets) : guideOf(context, only),
    ),
  );
}

/** A positional target names the one field of a single-field anonymous struct (§5.2). */
function fieldName(
  name: string | undefined,
  fields: ReadonlyMap<string, Expression> | undefined,
): string | undefined {
  return name ?? (fields?.size === 1 ? fields.keys().next().value : undefined);
}

function fixedDestination(target: PreparedTarget): Type | undefined {
  return target.kind === 'place' && target.keyedFields === undefined && target.type.kind !== 'error'
    ? target.type
    : undefined;
}

function tupleGuide(context: BodyContext, targets: readonly PreparedTarget[]): Type {
  return tupleType(targets.map((target) => guideOf(context, target)));
}

/** An anonymous struct's field positions are unknown until its RHS is checked. Its open type
 * carries field
 * guidance to each literal constructor, including those reached through a conditional or sugar. */
function guideOf(context: BodyContext, target: PreparedTarget): Type {
  if (target.kind !== 'destructuring') {
    return fixedDestination(target) ?? placeholderOf(context, target.node).type;
  }
  const { destructuring } = target;
  if (destructuring.kind === 'tuple') {
    return tupleGuide(context, destructuring.elements);
  }
  const named = new Map<string, Type>();
  let positional: Type | undefined;
  for (const { name, target: field } of destructuring.items) {
    const type = guideOf(context, field);
    if (name === undefined) {
      positional = type;
    } else {
      named.set(name.text, type);
    }
  }
  return anonymousStructPlaceholder(context, target.node, { named, positional });
}

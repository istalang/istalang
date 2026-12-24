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
import type { WrittenElement } from '../../resolution/calls/collection-functions.ts';
import type { Type } from '../../types/type/index.ts';
import { tupleType } from '../../types/type/tuples.ts';
import { anonymousStructPlaceholder, placeholderOf } from '../agreement/placeholders.ts';

interface Place {
  readonly type: Type;
  readonly keyedFields: readonly Type[] | undefined;
  /** The element it is, where the value written chooses what writes it: `type` is what any takes. */
  readonly undecided?: WrittenElement | undefined;
}

export type PreparedTarget =
  | ({
      readonly kind: 'place';
      readonly node: Expression;
      /** A scalar RHS takes its fit at the write. A dynamic key takes the fit for its selected field. */
      readonly source: Expression | undefined;
    } & Place)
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

export function assignmentDestinations(
  context: BodyContext,
  assignment: Assignment,
  place: (node: Expression) => Place,
) {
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
      : { kind: 'place', node: bare, source, ...place(bare) };
  }
  function prepareTuple(nodes: readonly Expression[], source: Expression | undefined) {
    const elements = tupleParts(source);
    return nodes.map((node, index) => prepare(node, elements[index]));
  }
  const [only] = assignment.targets;
  const single =
    only !== undefined && assignment.targets.length === 1 ? prepare(only, value) : undefined;
  const targets = single === undefined ? prepareTuple(assignment.targets, value) : [single];
  if (single !== undefined && single.kind !== 'destructuring') {
    return { targets, type: context.expression(value, fixedDestination(single)) };
  }
  const check = () => {
    const expected = single === undefined ? tupleGuide(context, targets) : guideOf(context, single);
    return context.expression(value, expected);
  };
  return { targets, type: context.scopes.inOpenScope(check) };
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
    // An element its value chooses the function of guides none: the part is what it is, not either.
    const isUndecided = target.kind === 'place' && target.undecided !== undefined;
    const fixed = isUndecided ? undefined : fixedDestination(target);
    return fixed ?? placeholderOf(context, target.node).type;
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

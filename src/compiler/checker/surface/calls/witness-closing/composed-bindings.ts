/**
 * A witness called through a requirement (§8.2): its binding, over its own parameters, composed
 * with the binding the call through the requirement made, each parameter taking what the call
 * gave the required parameter it takes.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { Binding, RestItem } from '../call-bindings.ts';

/**
 * A witness's `binding`, over its own parameters, taking the required function's in their order,
 * composed with the `required` binding the call through the requirement made (§8.2): each of the
 * witness's parameters takes what the call gave the required parameter it takes, or its own
 * default, and its pack each such parameter's in turn.
 */
export function composed(binding: Binding, required: Binding): Binding {
  return binding.map((source) => {
    switch (source.kind) {
      case 'argument':
        return requiredSource(required, source.index);
      case 'rest':
        return {
          kind: 'rest',
          items: source.items.flatMap((item) => composedItem(item, required)),
        };
      default:
        return source;
    }
  });
}

/**
 * `item`, which a witness's rest parameter collects of the required function's parameters, as the
 * call through the requirement passes them: what it gave that parameter, whose items a spread
 * splices in, and the array a required rest parameter collects as one item.
 */
function composedItem(item: RestItem, required: Binding): readonly RestItem[] {
  if (item.kind === 'collected') {
    const items = item.items.flatMap((each) => composedItem(each, required));
    return [{ kind: 'collected', items }];
  }
  const source = requiredSource(required, item.index);
  switch (source.kind) {
    case 'argument':
      return [{ kind: 'passed', index: source.index, isSpread: item.isSpread }];
    case 'rest':
      return item.isSpread ? source.items : [{ kind: 'collected', items: source.items }];
    default:
      return unreachable('A required function has no defaults; checking refuses them.');
  }
}

/** What the call through a requirement, bound by `required`, gives its parameter `index`. */
function requiredSource(required: Binding, index: number): Binding[number] {
  return required[index] ?? unreachable(`No required parameter ${index} is bound.`);
}

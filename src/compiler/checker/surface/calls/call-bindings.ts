/** How a resolved call binds its arguments to the chosen function's parameters: each argument's parameter, what a rest parameter collects, and the order they are passed in. */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { ResolvedCall } from './resolved-call.ts';

/**
 * Where each parameter of a called function takes its value from, in parameter order (§6.1): an
 * argument the call passes, numbered as passed (a method's receiver first, then the others as
 * written); for a rest parameter, the items it collects, into an array or a pack's tuple; its
 * default, which the call leaves out and the function computes from the parameters before it as
 * the call starts; and last, after every written one's, where it takes one, its `__context`'s:
 * its context, which the call fills by name, of
 * the struct its argument `spread` spreads where it gives one, else of what the functions around
 * it provide (§6.1; lowering/calls/contexts.ts).
 */
export type Binding = readonly ParameterSource[];

/**
 * The parameters the arguments of a call still being written fill so far: each as a `Binding`'s, a
 * parameter no argument gives yet unfilled.
 */
export type PartialBinding = readonly (ParameterSource | undefined)[];

type ParameterSource =
  | { readonly kind: 'argument'; readonly index: number }
  | { readonly kind: 'rest'; readonly items: readonly RestItem[] }
  | { readonly kind: 'default' }
  | { readonly kind: 'context'; readonly spread?: number | undefined };

/**
 * What a rest parameter collects: an argument, or an array collected of items in turn, which only
 * composing a call through a requirement makes: a witness's pack taking the required function's
 * rest parameter whole (witness-closing/index.ts).
 */
export type RestItem = PassedItem | CollectedItem;

/** An argument a rest parameter collects: its number, and whether it spreads its items (§6.1). */
interface PassedItem {
  readonly kind: 'passed';
  readonly index: number;
  readonly isSpread: boolean;
}

/** An array of the items it lists, one item of the rest parameter collecting it. */
interface CollectedItem {
  readonly kind: 'collected';
  readonly items: readonly RestItem[];
}

/**
 * The arguments `binding` passes, in parameter order, each as a rest parameter's item is: a
 * parameter's own argument spreads nothing; a default or a context passes none. A written call's binding, which
 * collects no array of its own (`passedOf`).
 */
export function argumentsInOrder(binding: Binding): readonly PassedItem[] {
  return binding.flatMap((source) => {
    switch (source.kind) {
      case 'argument':
        return [{ kind: 'passed', index: source.index, isSpread: false }];
      case 'rest':
        return source.items.map(passedOf);
      default:
        return [];
    }
  });
}

/**
 * The argument, by number, whose struct `binding` spreads into its callee's context (§6.1); none
 * where the functions around the call provide it, or the callee takes none.
 */
export function contextSpreadOf(binding: Binding | undefined): number | undefined {
  const source = binding?.find((each) => each.kind === 'context');
  return source?.kind === 'context' ? source.spread : undefined;
}

/** `item`, an item of a written call's rest parameter: an argument, never an array composed in. */
export function passedOf(item: RestItem): PassedItem {
  return item.kind === 'passed'
    ? item
    : unreachable('Only a call composed through a requirement collects an array of its own.');
}

/** The arguments `items` pass, those of an array collected of them included, in order. */
export function argumentsOf(items: readonly RestItem[]): readonly number[] {
  return items.flatMap((item) => (item.kind === 'passed' ? [item.index] : argumentsOf(item.items)));
}

const parametersByArgument = new WeakMap<PartialBinding, ReadonlyMap<number, number>>();

/** By argument number, the parameter `binding` passes it to, a rest parameter's items included. */
export function parameterOfArgument(binding: PartialBinding): ReadonlyMap<number, number> {
  return memo(parametersByArgument, binding, () => {
    const parameters = new Map<number, number>();
    for (const [parameter, source] of binding.entries()) {
      if (source?.kind === 'argument') {
        parameters.set(source.index, parameter);
      } else if (source?.kind === 'rest') {
        for (const index of argumentsOf(source.items)) {
          parameters.set(index, parameter);
        }
      }
    }
    return parameters;
  });
}

/** Which parameter receives this argument as numbered inside the written parentheses. */
export function parameterOfWrittenArgument(call: ResolvedCall, index: number): number | undefined {
  return parameterOfArgument(call.binding).get(index + (call.receiver === undefined ? 0 : 1));
}

/** Whether `binding` passes every parameter the argument of its own number, so no default runs. */
export function passesAll(binding: Binding): boolean {
  return binding.every((source, index) => source.kind === 'argument' && source.index === index);
}

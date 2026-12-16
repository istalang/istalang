/**
 * Tables with one handler per kind of a discriminated union: tree nodes for every phase that walks
 * the tree, instructions for load validation and code generation (architecture: Registries).
 *
 * A table is exhaustive by type: a new kind fails to compile until every table over its union says
 * what to do with it, which a `switch` with a `default` would let slip. Each handler receives the
 * item narrowed to its kind, after the table's own context; a table that needs none takes
 * `undefined`. Most unions discriminate on `kind`; one discriminating on another field (the flow
 * IR's operations, on `op`) names it, and its tables work alike.
 */

/** One handler per value of `Item`'s `Key`, each called with the context and the narrowed item. */
export type HandlersBy<
  Key extends string,
  Context,
  Item extends { readonly [K in Key]: string },
  Args extends readonly unknown[],
  Result,
> = {
  readonly [Kind in Item[Key]]: (
    context: Context,
    item: Extract<Item, { readonly [K in Key]: Kind }>,
    ...args: Args
  ) => Result;
};

/** One handler per kind of `Item`, each called with the table's context and the narrowed item. */
export type Handlers<
  Context,
  Item extends { readonly kind: string },
  Args extends readonly unknown[],
  Result,
> = HandlersBy<'kind', Context, Item, Args, Result>;

/** The handler of `item`'s value of `key`, typed for the item as its union sees it. */
export function handlerBy<
  Key extends string,
  Context,
  Item extends { readonly [K in Key]: string },
  Args extends readonly unknown[],
  Result,
>(
  key: Key,
  handlers: HandlersBy<Key, Context, Item, Args, Result>,
  item: Item,
): (context: Context, item: Item, ...args: Args) => Result {
  const kind: Item[Key] = item[key];
  return handlers[kind] as (context: Context, item: Item, ...args: Args) => Result;
}

/** The handler of `item`'s kind, typed for the item as its union sees it. */
export function handlerOf<
  Context,
  Item extends { readonly kind: string },
  Args extends readonly unknown[],
  Result,
>(
  handlers: Handlers<Context, Item, Args, Result>,
  item: Item,
): (context: Context, item: Item, ...args: Args) => Result {
  return handlerBy('kind', handlers, item);
}

/** Handlers for some kinds of `Item`; the rest fall to the default its lookup names (`handlerOrElse`). */
export type SomeHandlers<
  Context,
  Item extends { readonly kind: string },
  Args extends readonly unknown[],
  Result,
> = Partial<Handlers<Context, Item, Args, Result>>;

/** The handler of `item`'s kind in `handlers`, or `otherwise` for a kind the table leaves out. */
export function handlerOrElse<
  Context,
  Item extends { readonly kind: string },
  Args extends readonly unknown[],
  Result,
>(
  handlers: SomeHandlers<Context, Item, Args, Result>,
  item: Item,
  otherwise: (context: Context, item: Item, ...args: Args) => Result,
): (context: Context, item: Item, ...args: Args) => Result {
  const kind: Item['kind'] = item.kind;
  const handler = handlers[kind] as
    | ((context: Context, item: Item, ...args: Args) => Result)
    | undefined;
  return handler ?? otherwise;
}

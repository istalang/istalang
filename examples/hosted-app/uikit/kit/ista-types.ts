/**
 * The ista types a prop's zod schema stands for beyond the kit's primitives (generate.ts maps
 * `z.string()`, `int()`, `z.boolean()` and arrays itself): a kit enum (`variantsOf`, or `enumOf` when
 * every variant is bare) or struct (`structOf`), generated where the catalog places it
 * (components.ts `TYPES`), or a type of another package (`istaType`, `json`), each with the zod
 * schema of its JSON; a choice's value (`choiceValue`), the type parameter `V` of what holds one; and
 * an extern the kit declares (`externOf`), generated beside them, whose key the page spells from it
 * (externs.ts).
 */

import { z } from 'zod';

/** A kit enum or struct, generated where the catalog places it, or a type another package declares. */
export type IstaName =
  | { readonly kind: 'param'; readonly name: string }
  | { readonly kind: 'enum'; readonly name: string }
  | { readonly kind: 'struct'; readonly name: string }
  | { readonly kind: 'foreign'; readonly name: string; readonly module: string };

export const istaNames = z.registry<IstaName>();

/** An ista `Int`, which crosses as a `bigint`. */
export const int = () => z.bigint();

/** A choice's value as it crosses: the JSON of whatever an option holds. */
export type ChoiceValue = unknown;

/**
 * A choice's value, the type parameter `V` of an option and of the input binding one, so an app
 * chooses among its own type (an enum's variants, strings) with no key of its own for each: it
 * crosses as its JSON, and the option a person picks goes back to its state as that JSON, which the
 * state decodes. A struct or a component holding one is generic in `V`, a `String` by default.
 */
export const choiceValue = () =>
  z.custom<ChoiceValue>(() => true).register(istaNames, { kind: 'param', name: 'V' });

/** An ista struct of `shape`'s fields, in order; a nullable field is optional, none by default. */
export const structOf = <const S extends z.ZodRawShape>(name: string, shape: S) =>
  z.object(shape).register(istaNames, { kind: 'struct', name });

/** An ista type of another package, as its JSON (`wire`) crosses. */
export const istaType = <T extends z.ZodType>(name: string, module: string, wire: T): T => {
  istaNames.add(wire, { kind: 'foreign', name, module });
  return wire;
};

/** An ista enum, each variant's fields in order (none for a bare variant). */
export const variantsOf = <const V extends Readonly<Record<string, z.ZodRawShape>>>(
  name: string,
  variants: V,
) =>
  z
    .discriminatedUnion(
      '_type',
      Object.entries(variants).map(([tag, shape]) =>
        z.object({ _type: z.literal(tag), ...shape }),
      ) as unknown as [z.ZodObject, ...z.ZodObject[]],
    )
    .register(istaNames, { kind: 'enum', name }) as unknown as z.ZodType<
    {
      [T in keyof V]: { readonly _type: T } & { readonly [F in keyof V[T]]: z.output<V[T][F]> };
    }[keyof V]
  >;

/** The std's `Json`, typed in TS as `T`, what the JSON holds (a drawing's nodes). */
export const json = <T>() =>
  istaType(
    'Json',
    '/std/json',
    z.custom<T>(() => true),
  );

/** An extern the kit declares: its name and its parameters, in order. */
export interface Extern<P extends z.ZodRawShape = z.ZodRawShape> {
  readonly name: string;
  readonly params: P;
}

export const externOf = <const P extends z.ZodRawShape>(name: string, params: P): Extern<P> => ({
  name,
  params,
});

/** An ista enum of bare variants, generated from `values`. */
export const enumOf = <const V extends readonly [string, ...string[]]>(name: string, values: V) =>
  variantsOf(
    name,
    Object.fromEntries(values.map((value) => [value, {}])) as {
      readonly [K in V[number]]: Record<never, never>;
    },
  );

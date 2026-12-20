/**
 * The ista types a prop's zod schema stands for beyond the kit's primitives (generate.ts maps
 * `z.string()`, `int()`, `z.boolean()` and arrays itself): a kit enum (`variantsOf`, or `enumOf` when
 * every variant is bare) or struct (`structOf`), generated where the catalog places it
 * (components.ts `TYPES`), or a type of another package (`istaType`, `json`), each with the zod
 * schema of its JSON; and a type parameter (`TypeParam`, registered as `param`), which makes what
 * holds it, a kit struct or a component, generic in it.
 *
 * A kit enum or struct may carry its help (`TypeDoc`): a sentence for the type and a line per variant
 * or field, which the generator writes as the comments the LSP shows (doc-comments.ts).
 */

import { z } from 'zod';

/** A trait a type parameter's bound names: a std or kit trait by its module, a built-in one
 * (`Inert`) by its name alone. */
interface Trait {
  readonly name: string;
  readonly module?: string;
}

/** A type parameter: its name, the traits its bound names, and the type it is where a caller says
 * nothing of it. */
export interface TypeParam {
  readonly name: string;
  readonly bound: readonly Trait[];
  readonly fallback: string;
}

/** A kit type's help: a sentence for the type, a line per variant or field (its `members`). */
export interface TypeDoc<M extends string = string> {
  readonly about: string;
  readonly members: { readonly [K in M]: string };
}

/** A kit enum or struct, generated where the catalog places it, or a type another package declares. */
export type IstaName =
  | ({ readonly kind: 'param' } & TypeParam)
  | { readonly kind: 'enum'; readonly name: string; readonly doc?: TypeDoc }
  | { readonly kind: 'struct'; readonly name: string; readonly doc?: TypeDoc }
  | { readonly kind: 'foreign'; readonly name: string; readonly module: string };

export const istaNames = z.registry<IstaName>();

/** An ista `Int`, which crosses as a `bigint`. */
export const int = () => z.bigint();

/** `doc` as the registry holds it, none left out. */
const documented = (doc: TypeDoc | undefined) => (doc === undefined ? {} : { doc });

/** An ista struct of `shape`'s fields, in order; a nullable field is optional, none by default. */
export const structOf = <const S extends z.ZodRawShape>(
  name: string,
  shape: S,
  doc?: TypeDoc<keyof S & string>,
) => z.object(shape).register(istaNames, { kind: 'struct', name, ...documented(doc) });

/** An ista type of another package, as its JSON (`wire`) crosses. */
export const istaType = <T extends z.ZodType>(name: string, module: string, wire: T): T => {
  istaNames.add(wire, { kind: 'foreign', name, module });
  return wire;
};

/** An ista enum, each variant's fields in order (none for a bare variant). */
export const variantsOf = <const V extends Readonly<Record<string, z.ZodRawShape>>>(
  name: string,
  variants: V,
  doc?: TypeDoc<keyof V & string>,
) =>
  z
    .discriminatedUnion(
      '_type',
      Object.entries(variants).map(([tag, shape]) =>
        z.object({ _type: z.literal(tag), ...shape }),
      ) as unknown as [z.ZodObject, ...z.ZodObject[]],
    )
    .register(istaNames, { kind: 'enum', name, ...documented(doc) }) as unknown as z.ZodType<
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

/** An ista enum of bare variants, generated from `values`. */
export const enumOf = <const V extends readonly [string, ...string[]]>(
  name: string,
  values: V,
  doc?: TypeDoc<V[number]>,
) =>
  variantsOf(
    name,
    Object.fromEntries(values.map((value) => [value, {}])) as {
      readonly [K in V[number]]: Record<never, never>;
    },
    doc,
  );

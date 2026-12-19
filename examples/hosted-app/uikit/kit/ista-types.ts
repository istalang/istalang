/**
 * The ista types a prop's zod schema stands for beyond the kit's primitives (generate.ts maps
 * `z.string()`, `int()`, `z.boolean()` and arrays itself): a kit enum (`enumOf`), generated beside
 * its schema, or a type of another package (`istaType`), each with the zod schema of its JSON.
 */

import { z } from 'zod';

/** A kit enum, generated where the catalog places it, or a type another package's module declares. */
export type IstaName =
  | { readonly kind: 'enum'; readonly name: string }
  | { readonly kind: 'foreign'; readonly name: string; readonly module: string };

export const istaNames = z.registry<IstaName>();

/** An ista `Int`, which crosses as a `bigint`. */
export const int = () => z.bigint();

/** An ista enum of bare variants, generated from `values` (its folder is the catalog's). */
export const enumOf = <const V extends readonly [string, ...string[]]>(name: string, values: V) =>
  z.object({ _type: z.enum(values) }).register(istaNames, { kind: 'enum', name });

/** An ista type of another package, as its JSON (`wire`) crosses. */
export const istaType = <T extends z.ZodType>(name: string, module: string, wire: T): T => {
  istaNames.add(wire, { kind: 'foreign', name, module });
  return wire;
};

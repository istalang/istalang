/**
 * What lowering hands folding (index.ts): its tables as a Definition's, but for what only folding
 * reads, so no Definition can hold it.
 *
 * - **A code entry's own items** are what its field loops run at run time read by pass
 *   (definition.md, "Field loops"): folding puts them first in each of its instances'
 *   dictionaries. A schema of their own, not the code entry's, keeps them out of every persisted
 *   format, while the std's kept entries renumber what they name as any reference.
 */

import { z } from 'zod';
import { dictionary } from '../../../../definition/tables/dictionaries.ts';
import { codeFunction, functionDefinition } from '../../../../definition/tables/functions.ts';
import { keyTables, tables } from '../../../../definition/tables/index.ts';

const [, externFunction] = functionDefinition.options;

/** A function entry as lowering writes it: a code entry with its own items, if any. */
export const unfoldedFunction = z.discriminatedUnion('kind', [
  codeFunction.extend({ items: dictionary.shape.items.optional() }),
  externFunction,
]);

export type UnfoldedFunction = z.output<typeof unfoldedFunction>;

export type UnfoldedCode = Extract<UnfoldedFunction, { readonly kind: 'code' }>;

export const unfoldedTables = tables
  .omit({ ...keyTables, dictionaries: true })
  .extend({ functions: z.array(unfoldedFunction) });

/** A Definition as lowering finished it, before folding and numbering by key. */
export type Unfolded = z.output<typeof unfoldedTables>;

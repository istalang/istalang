/**
 * The one rule of every index, and the references into the Definition's tables and the snapshot's
 * heap: a module, function, type, constant or dictionary into the Definition's tables, an object or binding
 * into the snapshot's. A reference into a table has a schema of its own, so a walk of a
 * Definition's schema finds each kind of reference (references.ts).
 */

import { z } from 'zod';

/** The one rule of every index; each table's references get a schema of their own from it. */
export const indexSchema = () => z.int().nonnegative();

const index = indexSchema();

export const moduleId = indexSchema();
export const functionId = indexSchema();
export const dictionaryId = indexSchema();
/**
 * A function, and the dictionary of its instance, referred to as what a function value runs:
 * holding or reading the reference runs nothing (references.ts).
 */
export const namedFunctionId = indexSchema();
export const namedDictionaryId = indexSchema();
export const typeId = indexSchema();
export const constantId = indexSchema();
export const objectId = index;
/** A binding of a function slot in a test (§18), numbered from its instance's object serial. */
export const bindingId = index;

export type FunctionId = z.output<typeof functionId>;
export type TypeId = z.output<typeof typeId>;
export type ConstantId = z.output<typeof constantId>;
export type DictionaryId = z.output<typeof dictionaryId>;

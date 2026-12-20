/**
 * What a table sorts by: the type parameter `K` of its columns and its sort, so a column names its
 * sort by what it means to the app (an enum's variant), never by where it sits, and the process
 * sorting the rows reads a meaning, not the view's column order. It crosses as its JSON and is
 * keyed as every value the kit keys (values/picked/value-key.ts).
 */

import { z } from 'zod';
import { istaNames, type TypeParam } from '../../kit/ista-types.ts';

/** The parameter a table's sort key is. */
const SORT_KEY: TypeParam = {
  name: 'K',
  bound: [{ name: 'Inert' }, { name: 'Encodable', module: '/std/json' }],
  fallback: 'String',
};

/** A sort key in a schema. */
export const sortKey = () =>
  z.custom<unknown>(() => true).register(istaNames, { kind: 'param', ...SORT_KEY });

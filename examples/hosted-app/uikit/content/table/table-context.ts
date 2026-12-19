/**
 * What a table tells its rows: its columns, by which a row aligns its cells, and its selection, if
 * it has one, which a row toggles its id in.
 */

import { createContext } from 'react';
import type { z } from 'zod';
import type { Edited } from '../../kit/ui.ts';
import type { column } from './table.schema.ts';

export interface TableRows {
  readonly columns: readonly z.output<typeof column>[];
  readonly selection: Edited<string[]> | null;
}

export const TableContext = createContext<TableRows>({ columns: [], selection: null });

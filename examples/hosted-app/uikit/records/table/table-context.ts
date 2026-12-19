/**
 * What a table tells its rows: its columns, by which a row aligns its cells; its selection, if it
 * has one, which a row toggles its id in; and whether any row has actions, so each row keeps their
 * column or none does.
 */

import { createContext } from 'react';
import type { z } from 'zod';
import type { Edited } from '../../kit/ui.ts';
import type { tableColumn } from './table.schema.ts';

export interface TableRows {
  readonly columns: readonly z.output<typeof tableColumn>[];
  readonly selection: Edited<string[]> | null;
  readonly rowActions: boolean;
}

export const TableContext = createContext<TableRows>({
  columns: [],
  selection: null,
  rowActions: false,
});

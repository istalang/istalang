/**
 * The kit's catalog: every component by group, and every kit enum its props hold, by the folder
 * each lives in (`<group>/<folder>/`). The generator writes ista for each (kit/generate.ts), and a
 * drawing's nodes are its components' (`Node`), so a component's React view is required by the
 * type of the renderer's table (drawing.tsx).
 */

import { badge } from './content/badge/badge.schema.ts';
import { personName } from './content/person-name/person-name.schema.ts';
import { stat } from './content/stat/stat.schema.ts';
import { text } from './content/text/text.schema.ts';
import { tone } from './content/tone/tone.schema.ts';
import { button } from './inputs/button/button.schema.ts';
import { dateField } from './inputs/date-field/date-field.schema.ts';
import { numberField } from './inputs/number-field/number-field.schema.ts';
import { textField } from './inputs/text-field/text-field.schema.ts';
import { toggle } from './inputs/toggle/toggle.schema.ts';
import type { WireNode } from './kit/wire.ts';
import { card } from './layout/card/card.schema.ts';
import { column } from './layout/column/column.schema.ts';
import { row } from './layout/row/row.schema.ts';
import { section } from './layout/section/section.schema.ts';
import { table } from './layout/table/table.schema.ts';
import { tableRow } from './layout/table-row/table-row.schema.ts';
import { when } from './layout/when/when.schema.ts';

export const GROUPS = {
  inputs: [textField, dateField, numberField, toggle, button],
  content: [badge, stat, personName, text],
  layout: [card, section, table, tableRow, row, column, when],
} as const;

export const ENUMS = { content: [tone] } as const;

export type Group = keyof typeof GROUPS;

type Kit = (typeof GROUPS)[Group][number];

export const COMPONENTS: readonly Kit[] = Object.values(GROUPS).flat();

/** A drawn node: one of the kit's components, tagged `_type`, its props as they cross. */
export type Node = { readonly [C in Kit as C['name']]: WireNode<C, Nodes> }[Kit['name']];

/** The nodes below one: an interface, so `Node` may name itself through it. */
export interface Nodes extends ReadonlyArray<Node> {}

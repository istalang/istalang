/**
 * The one alignment list; each component reads the alignments that mean something for it (kit-
 * design.md §1).
 */

import { enumOf } from '../../kit/ista-types.ts';

export const align = enumOf('Align', ['Start', 'Center', 'End', 'Stretch', 'Baseline'], {
  about:
    "Where something sits in its space: across a container, along a text's or a table column's lines, or against a menu's trigger.",
  members: {
    Start:
      "The start edge, which flips with the reading direction: where a `stack`'s children, a `text`'s lines and a table column's cells begin, and the trigger edge a `menu` lines up with. In a `row` it is the top.",
    Center:
      "Centred: the children across a `stack` or `row`, the lines of a `text`, a column's cells. A `menu` has no centre and opens from its trigger's end.",
    End: "The end edge (the bottom of a `row`). A table column's cells also take tabular figures, so numbers and money line up by digit; a `menu` opens from its trigger's end.",
    Stretch:
      "Children fill the width of a `stack` or the height of a `row`, though a `button` keeps its label's width. In a `text` or a table column the lines are justified; a `menu` opens from its trigger's end.",
    Baseline:
      'In a `row`, the first line of text of each child sits on one line, whatever their sizes. A `text` or a table column treats it as Start, a `menu` as End.',
  },
});

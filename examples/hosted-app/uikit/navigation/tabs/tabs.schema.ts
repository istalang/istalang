/**
 * Tabs' props and help. The tabs are options (the one option shape: a tab's id is its value), the
 * panels its children, each matched to its tab by its id.
 */

import { z } from 'zod';
import { editable, nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { choiceValue } from '../../values/option/choice-value.ts';
import { option } from '../../values/option/option.schema.ts';

export const tabs = defineComponent(
  'Tabs',
  {
    tabs: z.array(option),
    selected: editable(choiceValue()),
    children: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        "Switches between views of the same thing on one page, such as Details, Items and History: a row of tabs with the selected one underlined, and under it the selected tab's panel.",
      behaves:
        "Selecting a tab sets `selected` to its `value` and swaps the panel: only the `tabPanel` whose `id` is the selected value is drawn; any child that is not a `tabPanel` is never drawn. The arrow keys move between tabs. A tab shows its `icon`, and its `count` as a small pill after the label; its `description` is not drawn. Tabs never wrap: when they don't fit, the row scrolls sideways.",
      use: 'Views of one record or page: Details, Items, History, 2 to 7 of them. Every tab needs a `tabPanel` whose `id` is its `value`. Not for moving around the app.',
      props: {
        tabs: 'The tabs in order, as `Option`s: `label` names a tab, `count` adds a number after it (unread items), `value` ties it to its `tabPanel`.',
        selected:
          "The selected tab's `value`: bind a state of your own (an enum's variant, a string), set when a person picks a tab.",
        children: 'The panels, as the trailing block: one `tabPanel` per tab.',
      },
    },
  },
);

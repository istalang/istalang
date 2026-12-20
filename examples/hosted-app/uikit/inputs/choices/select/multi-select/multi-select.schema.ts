/** MultiSelect's props and help (kit: Select `multiple`); see singleSelect for why they are two. */

import { z } from 'zod';
import { defineComponent } from '../../../../kit/schema.ts';
import { REGULAR_FROM, SMALL_WINDOW } from '../../../../kit/styling/size-class.ts';
import { choiceValue } from '../../../../values/option/choice-value.ts';
import { boxedFieldDoc, field } from '../../../field/field.schema.ts';
import { listDoc, listProps, SEARCHABLE_PAST } from '../list-props.ts';

export const multiSelect = defineComponent(
  'MultiSelect',
  {
    ...field(z.array(choiceValue())),
    ...listProps,
  },
  {
    doc: {
      shows: `A field whose box holds the picked values as removable tags, then a button, or a search box, to add more. It opens a list of options below the box, as wide as the box. The box starts 40 px tall (44 in a compact box, under ${REGULAR_FROM} px) and grows as the tags wrap onto more rows.`,
      behaves: `Picking an item adds its value to the end of the bound list; a tag's remove button takes it out. A tag reads as its option's label alone, with no icon, count or description, or as the value itself when no option has it (a \`String\` as is, any other as its JSON). The list holds \`options\`, then each of \`groups\` under its title, each item showing its icon, label, count and description, a check on each picked one; with nothing to list it reads \`No options\`. The box says the placeholder while empty and \`Add…\` once something is picked.\n\nPast ${SEARCHABLE_PAST} options (grouped ones count) it turns searchable: the box holds a text input after the tags that opens the list on focus and filters it as typed, ignoring case and accents and matching anywhere in a label, the match in bold. Enter takes the first match when none is highlighted; leaving the box drops the typed text.\n\n\`disabled\` and \`readOnly\` drop the remove buttons and keep the list from opening: disabled greys the box, read only drops its border. An \`error\` gives the box a danger border and ring. In a window under ${SMALL_WINDOW} px wide the list opens as a sheet along its bottom edge, not below the box.`,
      use: 'Several values out of a list too long for a `checkboxGroup`, or open-ended ones: with `creatable` it needs no `options` at all, and takes tags such as emails typed in. For one value, `singleSelect`.',
      notes:
        "With `search` bound, what is typed goes to its state and the list shows exactly the `options` the page gives back, filtering nothing itself.\n\n`creatable` offers `Add \"text\"` last in the list when what is typed matches no option's label exactly, and adds the text as a value of its own. Only a select of `String` values gains one: any other value's state refuses text it can't decode, and nothing is added.",
      props: {
        ...boxedFieldDoc,
        ...listDoc,
        value:
          'The state holding the values picked, as `state.bind()`, in the order they were picked.',
        disabled:
          'Keeps the list from opening and the tags from being removed; the box greys, its text dims.',
        readOnly:
          'Keeps the list from opening and the tags from being removed, for a review step: the box loses its border and takes the panel fill, as a text box does.',
        placeholder:
          'What the box says while nothing is picked; `Add…` replaces it once something is.',
        loading:
          'Says `Loading…` in the box in place of the placeholder or `Add…`; the list still opens and picks.',
      },
    },
  },
);

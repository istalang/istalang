/**
 * Two components, SingleSelect and `multiSelect`, since what each binds differs (`select` itself is
 * ista's keyword; kit: Select). Both take the list's props (../list-props.ts) and draw through one
 * picker (../list-picker.tsx).
 */

import { defineComponent } from '../../../../kit/schema.ts';
import { choiceValue } from '../../../../values/option/choice-value.ts';
import { field, fieldDoc } from '../../../field/field.schema.ts';
import { listProps } from '../list-props.ts';

export const singleSelect = defineComponent(
  'SingleSelect',
  {
    ...field(choiceValue().nullable()),
    ...listProps,
  },
  {
    doc: {
      shows:
        "A field whose box, 40 px tall, shows the picked option's label (the placeholder in muted ink while none is picked) and a chevron. It opens a list of options below the box, as wide as the box.",
      behaves:
        "Picking an item stores its value and closes the list; a person can't clear it afterwards (the state can go back to `none`). The list holds `options`, then each of `groups` under its title, each item showing its icon, label, count and description, a check on the picked one; with nothing to list it reads `No options`. A value no option has shows as itself (a `String` as is, any other as its JSON).\n\nPast 8 options (grouped ones count) it turns searchable: the box becomes a text input that opens the list on focus and filters it as typed, ignoring case and accents and matching anywhere in a label, the match in bold. Enter takes the first match when none is highlighted; leaving the box drops the typed text and shows the picked label again.\n\n`disabled` and `readOnly` keep it from opening: disabled greys the box, read only drops its border. An `error` gives the box a danger border and ring. A compact box (under 520 px) makes the box 44 px tall; in a window under 640 px wide the list opens as a sheet along its bottom edge, not below the box.",
      use: 'One value out of a list too long to show whole; up to 5 options that all fit read better as a `radioGroup` or `segmentedControl`, where nothing needs opening. Give a long list `groups`, or let the page fill `options` from a lookup through `search`. For several values, `multiSelect`.',
      notes:
        "With `search` bound, what is typed goes to its state and the list shows exactly the `options` the page gives back, filtering nothing itself.\n\n`creatable` offers `Add \"text\"` last in the list when what is typed matches no option's label exactly, and picks the text as a value of its own. Only a select of `String` values gains one: any other value's state refuses text it can't decode, and nothing is added.",
      props: {
        ...fieldDoc,
        value:
          "The state holding the picked option's value, as `state.bind()`; `none` while nothing is picked.",
        error:
          'Why the value is wrong, shown in place of `help` in the danger colour with an alert icon; the box also gets a red border and ring. The kit checks nothing: set it from your own check, `none` for no error.',
        disabled: 'Keeps the list from opening; the box greys, its text dims.',
        readOnly:
          'Keeps the list from opening, for a review step: the box loses its border and takes the panel fill, as a text box does.',
        options: 'What to choose among (`Option`), listed before `groups`.',
        groups: 'Options under titles (`OptionGroup`), listed after `options`: for a long list.',
        searchable:
          "Whether the list has a search box: `none` leaves it to the list's size (past 8 options), `false` can't switch off a search that `search` or `creatable` asks for.",
        search:
          'A state to bind what is typed to, for a lookup the page does itself: the list then shows exactly the `options` given back. Makes the list searchable.',
        creatable:
          'Offers what was typed, when no option has it, as a value of its own (`String` selects only). Makes the list searchable.',
        placeholder: 'What the box says while nothing is picked.',
        loading:
          'Says `Loading…` in the box in place of the placeholder (and, in a list without search, of the picked label); the list still opens and picks.',
      },
    },
  },
);

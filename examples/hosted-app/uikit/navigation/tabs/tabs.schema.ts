/**
 * Switches between views of the same thing on one page (kit: Tabs): its tabs as options (the one
 * option shape: a tab's id is its value), the selected one a bind, its panels its children, each
 * shown under the tab its id names.
 */

import { z } from 'zod';
import { bind, nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { choiceValue } from '../../values/option/choice-value.ts';
import { option } from '../../values/option/option.schema.ts';

export const tabs = defineComponent('Tabs', {
  tabs: z.array(option),
  selected: bind(choiceValue()),
  children: nested({ trailing: true }),
});

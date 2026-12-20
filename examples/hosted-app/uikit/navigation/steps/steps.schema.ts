/**
 * Where a person is in a multi-step process (kit: Steps): its steps as options (their label and
 * description; the one option shape), in order, and the current one named by its value, as a
 * picker's choice is, so an app binds its own stage (an enum's variant), never a place in the list.
 * Steps before the current one are done and those after it upcoming; `current` is one of the
 * steps' values (the app's to keep so), else every step reads as upcoming. It is a bind so that, when
 * `revisit`, a finished step pressed goes back to it (the kit's `onStepClick`). `failed` marks the
 * current step red (the kit's `status: 'error'`).
 */

import { z } from 'zod';
import { bind } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { choiceValue } from '../../values/option/choice-value.ts';
import { option } from '../../values/option/option.schema.ts';

export const steps = defineComponent('Steps', {
  steps: z.array(option),
  current: bind(choiceValue()),
  failed: z.boolean().default(false),
  revisit: z.boolean().default(false),
});

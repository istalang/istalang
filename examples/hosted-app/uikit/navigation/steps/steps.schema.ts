/**
 * Where a person is in a multi-step process (kit: Steps): its steps as options (their label and
 * description; the one option shape), the current one zero-based, a bind so that, when `revisit`, a
 * finished step pressed goes back to it (the kit's `onStepClick`). `failed` marks the current step
 * red (the kit's `status: 'error'`). Steps are ordered, done before the current one and upcoming
 * after it, so `current` is an index, not an option's value as a picker's choice is: a step's value
 * only names it.
 */

import { z } from 'zod';
import { int } from '../../kit/ista-types.ts';
import { bind } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { option } from '../../values/option/option.schema.ts';

export const steps = defineComponent('Steps', {
  steps: z.array(option),
  current: bind(int()),
  failed: z.boolean().default(false),
  revisit: z.boolean().default(false),
});

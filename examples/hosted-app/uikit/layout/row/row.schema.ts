/** Children side by side, wrapping. */

import { children } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const row = defineComponent('Row', { children: children() });

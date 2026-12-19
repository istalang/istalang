/** Children one below another. */

import { children } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const column = defineComponent('Column', { children: children() });

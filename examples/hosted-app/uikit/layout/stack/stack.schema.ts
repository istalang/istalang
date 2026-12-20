/** Children in a column (kit: Stack), the default container. */

import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { align } from '../../values/align/align.schema.ts';
import { size } from '../../values/size/size.schema.ts';

export const stack = defineComponent('Stack', {
  gap: size.default({ _type: 'Md' }),
  align: align.default({ _type: 'Stretch' }),
  children: nested({ trailing: true }),
});

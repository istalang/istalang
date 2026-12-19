/**
 * One label and value pair of a DescriptionList: the value is its children (text, a Badge, a Link,
 * an Avatar with its name); a long one takes the whole row (`span`).
 */

import { z } from 'zod';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { span } from '../../values/span/span.schema.ts';

export const descriptionItem = defineComponent('DescriptionItem', {
  label: z.string(),
  span: span.default({ _type: 'Cell' }),
  value: nested({ trailing: true }),
});

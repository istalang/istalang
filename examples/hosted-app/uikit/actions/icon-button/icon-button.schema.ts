/**
 * A button showing only an icon (kit: IconButton); its `label` is still required, read by screen
 * readers and shown as its tooltip. With no `press`, a menu's trigger. It takes the one
 * `ButtonVariant` (Ghost unless told): the kit uses Ghost or Secondary, the app keeps to them.
 */

import { z } from 'zod';
import { action } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { icon } from '../../values/icon/icon.schema.ts';
import { size } from '../../values/size/size.schema.ts';
import { buttonVariant } from '../button/button.schema.ts';

export const iconButton = defineComponent('IconButton', {
  icon,
  label: z.string(),
  press: action({ optional: true }),
  variant: buttonVariant.default({ _type: 'Ghost' }),
  size: size.default({ _type: 'Md' }),
  disabled: z.boolean().default(false),
});

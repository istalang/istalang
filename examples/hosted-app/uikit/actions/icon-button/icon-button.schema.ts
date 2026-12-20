/** IconButton's props and help. It takes Button's one `ButtonVariant`, Ghost unless told. */

import { z } from 'zod';
import { action } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM } from '../../kit/styling/size-class.ts';
import { icon } from '../../values/icon/icon.schema.ts';
import { size } from '../../values/size/size.schema.ts';
import { button, buttonVariant } from '../button/button.schema.ts';

export const iconButton = defineComponent(
  'IconButton',
  {
    icon,
    label: z.string(),
    press: action({ optional: true }),
    variant: buttonVariant.default({ _type: 'Ghost' }),
    size: size.default({ _type: 'Md' }),
    disabled: z.boolean().default(false),
  },
  {
    doc: {
      shows:
        'A square button holding only an icon, for compact, well-known actions in rows and toolbars: edit, delete, more. Its `label` is what screen readers read and shows as its tooltip.',
      behaves: `A press runs its \`press\` action; \`disabled\` dims it and takes no press. The label appears as a tooltip on hover (after half a second) and on keyboard focus, and on a long press on touch. It is as tall as a labelled \`button\` of its size, and as wide: 32, 40 and 48 px for Sm, Md and Lg. In a compact box (under ${REGULAR_FROM} px wide) Sm and Md grow to 40 and 44 px for touch.`,
      use: 'Edit, delete, more, in table rows, toolbars and section headers. It is Ghost, a bare icon until hovered; `ButtonVariant.Secondary` gives it a box. Left without a `press`, it is a trigger: as `menu`\'s `trigger`, a press opens the menu, as in `menu(trigger: iconButton(Icon.Ellipsis, "More"))`.',
      notes:
        "Don't wrap it in a `tooltip`: its label already is its tooltip. An action whose icon isn't well known deserves a `button` with words.",
      props: {
        press: button.doc.props.press,
        icon: 'The icon drawn; the only thing it shows.',
        label: 'Names the action: the tooltip and what screen readers read. Required.',
        variant: 'How much it stands out (`ButtonVariant`).',
        size: '`Sm` inside tables, toolbars and section headers.',
        disabled: 'Dims it and ignores presses.',
      },
    },
  },
);

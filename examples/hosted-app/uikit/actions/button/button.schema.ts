/**
 * Button's props and help. Its help is what the LSP shows an app's author (doc-comments.ts); what
 * is said there isn't repeated here.
 */

import { z } from 'zod';
import { enumOf } from '../../kit/ista-types.ts';
import { action } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { icon } from '../../values/icon/icon.schema.ts';
import { size } from '../../values/size/size.schema.ts';

export const buttonVariant = enumOf('ButtonVariant', ['Primary', 'Secondary', 'Ghost', 'Danger'], {
  about: "A button's weight: how much it stands out among the actions beside it.",
  members: {
    Primary:
      'The accent fill, for the single most important action of a Page, Card or Dialog: never two in one.',
    Secondary: 'A white box on the control hairline: every other action.',
    Ghost: 'Bare ink, no box until hovered: a quiet action, such as Cancel.',
    Danger: 'The danger fill: an action that destroys something, such as deleting a request.',
  },
});

export const button = defineComponent(
  'Button',
  {
    label: z.string(),
    press: action({ optional: true }),
    variant: buttonVariant.default({ _type: 'Secondary' }),
    size: size.default({ _type: 'Md' }),
    icon: icon.nullable(),
    loading: z.boolean().default(false),
    disabled: z.boolean().default(false),
  },
  {
    doc: {
      shows:
        'A button that starts an action or goes somewhere, its label saying what happens as a verb ("Approve", "Add item", never "OK" or "Yes"), with an optional leading icon.',
      behaves:
        "A press runs its `press` action. While `loading`, a spinner takes the icon's place, the label stays, and presses are ignored; `disabled` dims it and takes no press. It is as wide as its label, never stretched by its column. In a compact box (under 520 px wide) Sm and Md grow taller (40 and 44 px) for touch.",
      use: 'One Primary per Page, Card or Dialog; everything else Secondary or Ghost, and Danger only for destroying things. Several side by side go in `actions`, written primary last: it stacks them full width in a compact box and folds those past three into a More menu, never the primary. Use `Size.Sm` inside tables, toolbars and section headers.',
      notes:
        "Left without a `press`, it is a trigger: as `menu`'s `trigger`, a press opens the menu. For an action with no words, use `iconButton`, which keeps a label for screen readers.",
      props: {
        label: 'Says what a press does, as a verb. Required, even with an icon.',
        press: "What a press does (`responds`, `calls` or `runs`); none for a menu's trigger.",
        variant: 'How much it stands out (`ButtonVariant`).',
        size: '`Sm` inside tables, toolbars and section headers; `Lg` for a lone call to action.',
        icon: 'A leading icon, before the label.',
        loading: 'Shows a spinner in place of the icon and ignores presses, the label kept.',
        disabled: 'Dims it and ignores presses.',
      },
    },
  },
);

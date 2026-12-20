/** MenuItem's props and help. */

import { z } from 'zod';
import { action } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { icon } from '../../values/icon/icon.schema.ts';

export const menuItem = defineComponent(
  'MenuItem',
  {
    label: z.string(),
    press: action(),
    icon: icon.nullable(),
    danger: z.boolean().default(false),
    disabled: z.boolean().default(false),
    shortcut: z.string().nullable(),
  },
  {
    doc: {
      shows:
        'One action in a menu: an optional leading icon, its label, and at the end an optional shortcut hint.',
      behaves:
        "Pressing it runs its `press` and closes the menu. The item under the arrow keys or the pointer is tinted; `disabled` dims it and takes no press. A `danger` item's text is in the danger colour. The shortcut is set in monospace, at the end, and is only a hint: the item runs on a press, never on those keys.",
      use: 'Inside a `menu`, directly or in a `menuGroup`: `menuItem("Rename", runs(rename), icon: Icon.Pencil, shortcut: "R")`. `danger` is for an action that destroys something, such as deleting.',
      props: {
        label: 'What it does, as a verb; typing in the open menu jumps to the label it matches.',
        press: 'What a press does (`responds`, `calls` or `runs`). Required.',
        icon: 'A leading icon, before the label.',
        danger: 'Draws it in the danger colour: for an action that destroys something.',
        disabled: 'Dims it and ignores presses.',
        shortcut: 'The keys that do it too, shown as written (`⌘E`); the app binds none.',
      },
    },
  },
);

/** Breadcrumb's props and help. */

import { z } from 'zod';
import { action } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const breadcrumb = defineComponent(
  'Breadcrumb',
  {
    label: z.string(),
    press: action({ optional: true }),
  },
  {
    doc: {
      shows:
        'One step of a path: its label, a link back to that step while pressing it goes somewhere, plain text for the current page.',
      behaves:
        'With a `press` it is a link in the quiet ink, underlined and darker on hover, pressed by keyboard too; without one it is plain text in the strong ink. In a compact box `breadcrumbs` shows only the parent crumb, so that one needs a `press` to take the person back.',
      use: 'Only inside `breadcrumbs`: every crumb but the last has a `press`, the last (the current page) none.',
      props: {
        label: 'The step, as a noun: the name of the screen or record.',
        press: 'Where it goes (`responds`, `calls` or `runs`); none for the current page.',
      },
    },
  },
);

/** Badge's props and help. */

import { z } from 'zod';
import { defineComponent } from '../../kit/schema.ts';
import { icon } from '../../values/icon/icon.schema.ts';
import { tone } from '../../values/tone/tone.schema.ts';

export const badge = defineComponent(
  'Badge',
  {
    label: z.string(),
    tone: tone.default({ _type: 'Neutral' }),
    dot: z.boolean().default(false),
    icon: icon.nullable(),
  },
  {
    doc: {
      shows:
        'A short status or category on a record: one or two words on a small chip tinted by its `tone`, led by a dot or an icon.',
      behaves:
        'It is not interactive and has no states of its own. `Tone.Neutral` is the muted fill with the main ink, `Tone.Success`, `Tone.Warning` and `Tone.Danger` take their status colours, `Tone.Info` a tinted fill with the secondary ink. With both a `dot` and an `icon`, only the icon shows. The chip keeps its size (11.5 px text, 6 px corners) in any box.',
      use: "Statuses and categories on a table row, a list item or a record, and as a `page`'s `status`; `dot` marks a status, a category goes without. Each tone keeps one meaning across the app: `Success` done and good (approved, paid), `Warning` needs attention soon (due, low stock), `Danger` failed or destructive (rejected, overdue), `Info` something happening (in review, new), `Neutral` no judgement (draft, counts). Longer text is a `text`.",
      props: {
        label: 'One or two words.',
        tone: 'What the status means (`Tone`).',
        dot: 'A leading dot, for a status as opposed to a category.',
        icon: 'A leading icon instead of the dot.',
      },
    },
  },
);

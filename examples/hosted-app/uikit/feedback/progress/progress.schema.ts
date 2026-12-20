/** Progress's props and help. */

import { z } from 'zod';
import { int } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';
import { tone } from '../../values/tone/tone.schema.ts';

export const progress = defineComponent(
  'Progress',
  {
    value: int().nullable(),
    label: z.string().nullable(),
    tone: tone.default({ _type: 'Neutral' }),
  },
  {
    doc: {
      shows:
        'A thin bar showing how far a known task has got, or that one of unknown length is running: an upload, an import, a quota. Above it go its label and, at the end of that line, the percentage.',
      behaves:
        'The bar fills to `value` percent, never past its full width; the percentage written is `value` as given, so 104 reads 104%. With no `value` the percentage is left out and a still segment sits in the middle of the bar. With neither a label nor a value there is no line above the bar. It is as wide as its container, and nothing a person does changes it.',
      use: '`progress(64, label: "Uploading")`. Over a limit it does not change colour by itself: pass `Tone.Danger`. To show only that something is loading, a `spinner`.',
      props: {
        value: 'How far, as a percentage; none while it cannot be told.',
        label:
          'Shown above the bar, the percentage at its end; screen readers read it, or "Progress" if none.',
        tone: 'The colour of the bar (`Tone`): `Tone.Success` once done, `Tone.Danger` over a limit.',
      },
    },
  },
);

/** Text's props and help. */

import { z } from 'zod';
import { int } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';
import { align } from '../../values/align/align.schema.ts';
import { size } from '../../values/size/size.schema.ts';
import { tone } from '../../values/tone/tone.schema.ts';

export const text = defineComponent(
  'Text',
  {
    text: z.string(),
    size: size.default({ _type: 'Md' }),
    tone: tone.default({ _type: 'Neutral' }),
    muted: z.boolean().default(false),
    strong: z.boolean().default(false),
    lines: int().nullable(),
    align: align.default({ _type: 'Start' }),
  },
  {
    doc: {
      shows:
        "Body copy and short values: plain, translatable text in the kit's body size and ink. The only way to show prose.",
      behaves:
        "It wraps over as many lines as it needs, breaking a word too long to fit. `Size.Sm` is 13.5 px, for meta lines and dense lists; `Size.Md` and `Size.Lg` both draw at body size (15 px). `muted` draws it in the secondary ink and wins over `tone`. `Tone.Success`, `Tone.Warning` and `Tone.Danger` colour it, `Tone.Neutral` leaves the main ink and `Tone.Info` draws the secondary ink, as `muted` does. `strong` makes it semibold. `lines` cuts it after that many lines with an ellipsis, and hovering or focusing it shows the whole text in a tooltip. A text left at `Align.Start` follows its box, such as a table's end column; `Align.Stretch` justifies its lines and `Align.Baseline` lines up as `Start`.",
      use: "Sentences, paragraphs and short values: a meta line under a title (`Size.Sm`, `muted`), a status word (`tone`), a long value that mustn't take over a row (`lines`). A status or category on a record is a `badge`, ids and paths are `code`, titles are `heading`s.",
      notes: '`Align.Center` is for layouts that centre their content, such as an `emptyState`.',
      props: {
        text: 'The words, as plain text.',
        size: '`Sm` for meta lines and dense lists.',
        tone: 'What the words mean, as colour: success, warning and danger colour it.',
        muted: 'Secondary ink, for supporting lines; overrides `tone`.',
        strong: 'Semibold, for the one phrase that matters.',
        lines:
          'Cuts it after 1 to 3 lines (others draw as the nearest), the whole text in a tooltip.',
        align: 'How its lines line up in its box; `Center` only where the layout centres.',
      },
    },
  },
);

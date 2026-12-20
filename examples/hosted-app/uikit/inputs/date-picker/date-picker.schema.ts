/** DatePicker's props and help. */

import { z } from 'zod';
import { enumOf } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM, SMALL_WINDOW } from '../../kit/styling/size-class.ts';
import { boxedFieldDoc, field } from '../field/field.schema.ts';

export const dateMode = enumOf('DateMode', ['Date', 'DateTime', 'Range'], {
  about: 'What a date picker picks, and the ISO 8601 text its state holds for it.',
  members: {
    Date: 'One day, as `2026-03-10`.',
    DateTime: 'A day and a time to the minute, as `2026-03-10T09:30`.',
    Range: 'A first and a last day, as `2026-03-10/2026-03-18`.',
  },
});

export const datePicker = defineComponent(
  'DatePicker',
  {
    ...field(z.string()),
    mode: dateMode.default({ _type: 'Date' }),
    min: z.string().nullable(),
    max: z.string().nullable(),
    noWeekends: z.boolean().default(false),
  },
  {
    doc: {
      shows:
        "A date box under its label, as wide as its column, typed segment by segment in the reader's locale (its order, such as `dd/mm/yyyy`), with a calendar button at its end that opens a calendar to pick from.",
      behaves: `Its state holds ISO 8601 text (\`DateMode\` shows each form), empty for none. A day typed or picked is written to the state at once; a half-typed one (a year under 1000, say) isn't, and stays shown until the box is left. A range is written once both its ends are set. A day typed outside \`min\` and \`max\` is written as that bound; a weekend typed under \`noWeekends\` isn't written. In the calendar today is outlined and a picked day filled; a range's days between its ends sit on a muted fill; days outside the bounds are dimmed and weekends under \`noWeekends\` dimmed and struck through, neither can be picked. A single date's calendar has a \`Today\` button (a date and time gets today at 00:00), left out when the input can't be changed. The calendar opens below the box, above it near the window's bottom, 284 px wide; in a window under ${SMALL_WINDOW} px wide it is a sheet from the bottom edge at full width. In a narrow box a range's two ends wrap onto two lines. The box is 40 px high, 44 px in a compact box (under ${REGULAR_FROM} px wide).`,
      use: "A day, a day and time or a stretch of days a person knows: a due date, a day off, a trip. Set `min` and `max` to the days that make sense, and `noWeekends` for working days only. It pairs with `when` for dates that depend on an answer, such as a leave's dates once its kind is picked.",
      notes:
        'The state, `min` and `max` are plain `String`s, never a date type; `min` and `max` are `YYYY-MM-DD` text, and a time in either is ignored.',
      props: {
        ...boxedFieldDoc,
        mode: 'One `Date`, a `DateTime` to the minute, or a `Range` of days (`DateMode`).',
        min: "The earliest day, as `YYYY-MM-DD`: earlier days can't be picked, and one typed is written as `min`.",
        max: "The latest day, as `YYYY-MM-DD`: later days can't be picked, and one typed is written as `max`.",
        noWeekends:
          "Refuses the weekend of the reader's region (usually Saturday and Sunday): off in the calendar, and not written when typed.",
      },
    },
  },
);

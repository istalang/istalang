/** TimelineItem's props and help. */

import { z } from 'zod';
import { defineComponent } from '../../kit/schema.ts';
import { icon } from '../../values/icon/icon.schema.ts';
import { personId } from '../../values/person/person.schema.ts';
import { tone } from '../../values/tone/tone.schema.ts';

export const timelineItem = defineComponent(
  'TimelineItem',
  {
    title: z.string(),
    time: z.string(),
    description: z.string().nullable(),
    actor: personId.nullable(),
    tone: tone.default({ _type: 'Neutral' }),
    icon: icon.nullable(),
  },
  {
    doc: {
      shows:
        "One event of a `timeline`: a dot on the line, what happened with when it did at the title's end, and under it who did it and a line more.",
      behaves:
        "The dot takes its colour from `tone`, or holds `icon` when there is one. The time shows as a medium date and a short time, in the viewer's language and time zone; one that isn't a valid date shows as written. The line under the title joins the actor's name (the platform's, never the id) and the description with \" · \"; with neither, there is no line. It looks the same at every width.",
      use: "Only inside `timeline`. Pick the tone by what the event means, as everywhere: `Success` for an approval, `Danger` for a rejection, `Warning` for something needing attention, `Info` for something under way, `Neutral` for the rest. Use an icon when the kind of event isn't clear from its title.",
      props: {
        title: 'What happened, in a short phrase: "Submitted", "Approved by the manager".',
        time: 'When it happened, an ISO 8601 instant such as `2026-12-02T14:00:00Z`, which the page formats for the viewer.',
        description: 'A line more, after the actor: a comment, a reason. None draws nothing.',
        actor:
          "Who did it, by id; the page shows the platform's name for them. None for an event nobody did.",
        tone: "The dot's colour, by what the event means (`Tone`).",
        icon: 'An icon in the dot, in place of its plain centre.',
      },
    },
  },
);

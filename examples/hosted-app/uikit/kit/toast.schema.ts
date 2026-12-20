/** A toast as the kit declares it (toast.ista wraps it with defaults): the extern the browser's host
 * provides to show one, its key spelled from here (externs.ts). */

import { z } from 'zod';
import { tone } from '../values/tone/tone.schema.ts';
import { enumOf } from './ista-types.ts';
import { externOf } from './schema.ts';
import { SMALL_WINDOW } from './styling/size-class.ts';

export const toastDuration = enumOf('ToastDuration', ['Short', 'Long'], {
  about:
    'How long a toast shows before it goes by itself; a danger toast ignores it and stays until closed.',
  members: {
    Short: '4 seconds: a note to glance at.',
    Long: '8 seconds: a note to read.',
  },
});

export const showToast = externOf(
  'showToast',
  {
    message: z.string(),
    tone,
    duration: toastDuration,
  },
  `Shows \`message\` as a short note at the bottom of the person's window, over everything, a dialog included. Apps call \`toast\`, which defaults the tone to Neutral and the duration to Short.

It runs in the person's browser, from the code of a view; nothing is kept in the view's drawing, so a reconnect shows no note again. Several stack, the newest on top. A note is as wide as its message, up to 448 px, and spans the window under ${SMALL_WINDOW} px wide.

A neutral note has no icon; the other tones add theirs. A danger one is red, has a close button and stays until closed; every other goes by itself after its duration.`,
);

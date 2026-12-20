/**
 * A toast as the kit declares it (toast.ista wraps it with defaults): how long one stays, a short
 * note or a long one (4 or 8 seconds; a danger one stays until closed), and the extern the browser's
 * host provides to show one, its key spelled from here (externs.ts).
 */

import { z } from 'zod';
import { tone } from '../values/tone/tone.schema.ts';
import { enumOf } from './ista-types.ts';
import { externOf } from './schema.ts';

export const toastDuration = enumOf('ToastDuration', ['Short', 'Long']);

export const showToast = externOf('showToast', {
  message: z.string(),
  tone,
  duration: toastDuration,
});

/** How long a toast stays: a short note or a long one (4 or 8 seconds); a danger one stays until closed. */

import { enumOf } from './ista-types.ts';

export const toastDuration = enumOf('ToastDuration', ['Short', 'Long']);

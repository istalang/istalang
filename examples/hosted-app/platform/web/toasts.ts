/**
 * The page's side of a view's toasts (uikit/kit/toast.ista): the extern a view's `toast` calls, which
 * the page has the browser's host bind (connect.ts), and the toasts it shows, newest last (an
 * observable list, nanostores'). Each is gone once dismissed, or once its duration ran out
 * (`DURATIONS`), but a danger one, which stays until dismissed.
 */

import { atom } from 'nanostores';
import type { z } from 'zod';
import type { toastDuration } from '../../uikit/kit/toast.schema.ts';
import type { tone } from '../../uikit/values/tone/tone.schema.ts';
import type { ToneName } from '../../uikit/values/tone/tone.ts';

/** The extern's key, as the runtime binds it: toast.ista `showToast`. */
const SHOW_TOAST =
  '/lib/uikit/kit/toast.showToast(String, /lib/uikit/values/tone/tone.Tone, /lib/uikit/kit/toast-duration.ToastDuration)';

type ToastDuration = z.output<typeof toastDuration>['_type'];

/** How long a toast of each duration shows, in milliseconds. */
const DURATIONS: Readonly<Record<ToastDuration, number>> = { Short: 4000, Long: 8000 };

export interface Toast {
  readonly id: number;
  readonly message: string;
  readonly tone: ToneName;
}

/** The toasts a person's browser shows, and the extern that adds one. */
export function toastsOf() {
  const shown = atom<readonly Toast[]>([]);
  let made = 0;
  const dismiss = (id: number) => shown.set(shown.get().filter((toast) => toast.id !== id));
  return {
    externs: {
      [SHOW_TOAST]: (
        message: string,
        toned: z.output<typeof tone>,
        duration: z.output<typeof toastDuration>,
      ) => {
        made += 1;
        const id = made;
        shown.set([...shown.get(), { id, message, tone: toned._type }]);
        if (toned._type !== 'Danger') {
          setTimeout(() => dismiss(id), DURATIONS[duration._type]);
        }
        return null;
      },
    },
    shown: shown.get,
    dismiss,
    subscribe: shown.listen,
  };
}

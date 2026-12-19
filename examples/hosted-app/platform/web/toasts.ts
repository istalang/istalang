/**
 * The page's side of a view's toasts (uikit/kit/toast.ista): the extern a view's `toast` calls, which
 * the page has the browser's host bind (connect.ts), and the toasts it shows, newest last. Each is gone once dismissed,
 * or once its duration ran out (`DURATIONS`), but a danger one, which stays until dismissed.
 */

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
  let shown: readonly Toast[] = [];
  let made = 0;
  const listeners = new Set<() => void>();
  const changed = (next: readonly Toast[]) => {
    shown = next;
    for (const listener of listeners) {
      listener();
    }
  };
  const dismiss = (id: number) => changed(shown.filter((toast) => toast.id !== id));
  return {
    externs: {
      [SHOW_TOAST]: (
        message: string,
        toned: z.output<typeof tone>,
        duration: z.output<typeof toastDuration>,
      ) => {
        made += 1;
        const id = made;
        changed([...shown, { id, message, tone: toned._type }]);
        if (toned._type !== 'Danger') {
          setTimeout(() => dismiss(id), DURATIONS[duration._type]);
        }
        return null;
      },
    },
    shown: () => shown,
    dismiss,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

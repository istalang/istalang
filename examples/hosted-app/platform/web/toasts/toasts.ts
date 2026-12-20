/**
 * The page's side of a view's toasts (uikit/kit/toast.ista): the extern a view's `toast` calls
 * (toast.schema.ts `showToast`, its key spelled from there), which the page has the browser's host
 * bind (../connect.ts), and the toasts it shows, newest last (an observable list, nanostores').
 * Each is gone once dismissed, or once its duration ran out (`DURATIONS`), but a danger one, which
 * stays until dismissed.
 */

import { atom } from 'nanostores';
import type { z } from 'zod';
import { implement } from '../../../uikit/kit/codegen/externs.ts';
import { showToast, type toastDuration } from '../../../uikit/kit/toast.schema.ts';
import type { ToneName } from '../../../uikit/values/tone/tone.ts';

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
    externs: implement(showToast, ({ message, tone, duration }) => {
      made += 1;
      const id = made;
      shown.set([...shown.get(), { id, message, tone: tone._type }]);
      if (tone._type !== 'Danger') {
        setTimeout(() => dismiss(id), DURATIONS[duration._type]);
      }
      return null;
    }),
    shown: shown.get,
    dismiss,
    subscribe: shown.listen,
  };
}

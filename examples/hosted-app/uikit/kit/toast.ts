/**
 * The browser's side of a view's toasts (toast.ista): the extern a view's `toast` calls, bound by the
 * browser's host (host/browser), and the toasts it shows, newest last, each gone once dismissed.
 * How they are drawn and timed is the renderer's.
 */

import type { z } from 'zod';
import type { tone } from '../values/tone/tone.schema.ts';
import type { ToneName } from '../values/tone/tone.ts';

/** The extern's key, as the runtime binds it: toast.ista `showToast`. */
const SHOW_TOAST =
  '/lib/uikit/kit/toast.showToast(String, /lib/uikit/values/tone/tone.Tone, /lib/uikit/kit/toast.ToastDuration)';

export type ToastDuration = 'Short' | 'Long';

export interface Toast {
  readonly id: number;
  readonly message: string;
  readonly tone: ToneName;
  readonly duration: ToastDuration;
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
  return {
    externs: {
      [SHOW_TOAST]: (
        message: string,
        toned: z.output<typeof tone>,
        duration: { readonly _type: ToastDuration },
      ) => {
        made += 1;
        changed([...shown, { id: made, message, tone: toned._type, duration: duration._type }]);
        return null;
      },
    },
    shown: () => shown,
    dismiss: (id: number) => changed(shown.filter((toast) => toast.id !== id)),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

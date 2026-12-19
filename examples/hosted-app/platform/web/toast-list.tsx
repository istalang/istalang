/**
 * The person's toasts (kit: toast), at the bottom centre, newest on top, full width in a narrow
 * window: the page's ink with canvas text, a danger one marked by its icon, each closed by its
 * button. The page's store keeps them (toasts.ts); a view's `toast` adds one.
 */

import { CircleAlert, X } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import type { toastsOf } from './toasts.ts';

export function ToastList({ toasts }: { readonly toasts: ReturnType<typeof toastsOf> }) {
  const shown = useSyncExternalStore(toasts.subscribe, toasts.shown);
  return (
    <ol
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col-reverse items-center gap-2 px-4"
    >
      {shown.map(({ id, message, tone }) => (
        <li
          className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-(--radius) bg-ink-1 px-4 py-3 text-canvas text-row shadow-popover animate-[appFade_var(--dur)_var(--ease-out)] motion-reduce:animate-none sm:w-auto"
          key={id}
          role={tone === 'Danger' ? 'alert' : 'status'}
        >
          {tone === 'Danger' ? (
            <CircleAlert aria-hidden="true" className="size-4 shrink-0 text-(--danger-border)" />
          ) : null}
          <span className="flex-1">{message}</span>
          <button
            aria-label="Dismiss"
            className="rounded-sm p-0.5 opacity-70 hover:opacity-100"
            onClick={() => toasts.dismiss(id)}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </li>
      ))}
    </ol>
  );
}

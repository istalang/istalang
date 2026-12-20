/**
 * The person's toasts (kit: toast), at the bottom centre, newest on top, full width in a narrow
 * window, above everything, a dialog's scrim too: the page's ink with canvas text and its tone's
 * icon (none for neutral); a danger one in the danger fill, closed by its button, since it stays
 * until closed (the others go by themselves). The page's store keeps them (toasts.ts); a view's
 * `toast` adds one.
 */

import { useSyncExternalStore } from 'react';
import { CloseButton } from '../../../uikit/actions/glyph-buttons.tsx';
import { toneColours } from '../../../uikit/values/tone/tone.ts';
import { toneIcons } from '../../../uikit/values/tone/tone-icons.ts';
import type { toastsOf } from './toasts.ts';

export function ToastList({ toasts }: { readonly toasts: ReturnType<typeof toastsOf> }) {
  const shown = useSyncExternalStore(toasts.subscribe, toasts.shown);
  return (
    <ol
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-4 z-60 flex flex-col-reverse items-center gap-2 px-4"
    >
      {shown.map(({ id, message, tone }) => {
        const ToneIcon = toneIcons[tone];
        const danger = tone === 'Danger';
        return (
          <li
            className={`pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-(--radius) px-4 py-2.5 text-canvas text-sm shadow-dialog animate-[appFade_var(--dur)_var(--ease-out)] motion-reduce:animate-none sm:w-auto ${danger ? toneColours.Danger.fill : 'bg-ink-1'}`}
            key={id}
            role={danger ? 'alert' : 'status'}
          >
            {tone === 'Neutral' ? null : (
              <ToneIcon aria-hidden="true" className="size-4 shrink-0" />
            )}
            <span className="flex-1">{message}</span>
            {danger ? (
              <CloseButton compact={true} label="Dismiss" press={() => toasts.dismiss(id)} />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

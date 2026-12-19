/**
 * The look of an input's control, in the page's tokens (chysta's field look, its fieldClasses.ts):
 * one surface every typed control and picker shares, so inputs read alike; 16 px text below `md`,
 * since a phone zooms into a field whose text is smaller as it takes focus.
 */

/** A control's box: border, fill, focus ring, and how disabled and read-only show. */
export const controlClass =
  'w-full min-w-0 rounded-(--radius) border border-hairline-control bg-surface-elevated px-3 py-2 text-row text-ink-1 outline-none transition-[border-color,box-shadow] placeholder:text-ink-3 focus:border-outline-variant focus:ring-3 focus:ring-focus-ring aria-invalid:border-status-error disabled:cursor-not-allowed disabled:bg-panel disabled:text-ink-2 read-only:border-transparent read-only:bg-panel max-md:text-lg';

/** The mark a person checks (a checkbox's box, a radio's dot), wherever one is drawn: a checkbox, a
 * checkbox or radio group's options, a table row's selection. The browser's own control, tinted. */
export const markClass = 'size-4 shrink-0 accent-(--control-accent) disabled:cursor-not-allowed';

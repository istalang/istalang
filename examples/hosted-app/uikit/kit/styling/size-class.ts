/**
 * What makes a box set the size class its contents read (kit-design.md §2): an inline-size
 * container, which `@regular:` (from 520 px) and `@wide:` (from 840 px) variants measure
 * (styles/kit.css). Page body, Section, Card, Dialog and Grid cells set one; nothing else does, so a
 * component reads the nearest of them and never the window.
 */

export const SIZE_CLASS = '@container';

/** Where the regular and wide size classes start, in px: styles/kit.css's `--container-regular` and
 * `--container-wide`, which CSS can't import, held equal to these by size-class-widths.test.ts. */
export const REGULAR_FROM = 520;
export const WIDE_FROM = 840;

/** Tailwind's `sm` breakpoint in px, under which an overlay takes the window as a sheet: the one
 * width the kit reads off the window (kit-design.md §2). */
export const SMALL_WINDOW = 640;

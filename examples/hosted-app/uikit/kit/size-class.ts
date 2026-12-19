/**
 * What makes a box set the size class its contents read (kit-design.md §2): an inline-size
 * container, which `@regular:` (from 520 px) and `@wide:` (from 840 px) variants measure
 * (styles/kit.css). Page body, Section, Card, Dialog and Grid cells set one; nothing else does, so a
 * component reads the nearest of them and never the window.
 */

export const SIZE_CLASS = '@container';

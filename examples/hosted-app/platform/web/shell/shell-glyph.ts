/**
 * The look of the shell's glyph-only buttons (the drawer's menu and close, the theme's toggle): the
 * kit's icon button shape and focus ring, in the shell's own inks, since the kit's Ghost colours
 * are for the page's light ground and the shell is dark in both themes.
 */

import { focusRing } from '../../../uikit/actions/button/button.tsx';

export const shellGlyphClass = `grid size-10 shrink-0 place-items-center rounded-(--radius) text-shell-ink-2 transition-colors hover:bg-shell-hover hover:text-shell-ink ${focusRing}`;

/**
 * Light or dark: the page starts as the system prefers and the toggle switches it for the page's
 * life. The kit's dark theme is chysta's (`data-theme="dark"` on the document, styles/tokens.css),
 * so the theme sets that and nothing else.
 *
 * - index.html sets the first theme before the page paints, so a dark system sees no light flash
 *   while the bundle loads; `useTheme` starts from the attribute it finds.
 * - From then on the theme is the shell's state (one `useTheme`, shell.tsx), and the attribute is
 *   derived from it; every toggle drawn (the sidebar's, the drawer's) shows that one state.
 */

import { useLayoutEffect, useState } from 'react';

const DARK = 'dark';

/** The page's theme, and switching it. */
export interface Theme {
  readonly dark: boolean;
  readonly toggle: () => void;
}

/** The page's theme, owned by its caller, written to the document as it changes. */
export function useTheme(): Theme {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === DARK);
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (dark) {
      root.dataset.theme = DARK;
    } else {
      delete root.dataset.theme;
    }
  }, [dark]);
  return { dark, toggle: () => setDark(!dark) };
}

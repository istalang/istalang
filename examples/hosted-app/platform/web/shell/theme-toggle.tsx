/**
 * Light or dark: the page starts as the system prefers and the toggle switches it for the page's
 * life. The kit's dark theme is chysta's (`data-theme="dark"` on the document, styles/tokens.css),
 * so the toggle sets that and nothing else.
 *
 * - index.html sets the first theme before the page paints, so a dark system sees no light flash
 *   while the bundle loads; the toggle starts from the attribute it finds.
 * - From then on the theme is this component's state, and the attribute is derived from it.
 */

import { Moon, Sun } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useLayoutEffect, useState } from 'react';
import { Button } from 'react-aria-components';
import { focusRing } from '../../../uikit/actions/button/button.tsx';

const DARK = 'dark';

const turned = { opacity: 0, rotate: -90, scale: 0.6 } as const;

const isDark = () => document.documentElement.dataset.theme === DARK;

export function ThemeToggle(): ReactNode {
  const [dark, setDark] = useState(isDark);
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (dark) {
      root.dataset.theme = DARK;
    } else {
      delete root.dataset.theme;
    }
  }, [dark]);
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  const Icon = dark ? Moon : Sun;
  return (
    <Button
      aria-label={label}
      className={`grid size-9 shrink-0 place-items-center overflow-hidden rounded-full text-shell-ink-2 transition-colors hover:bg-shell-hover hover:text-shell-ink ${focusRing}`}
      onPress={() => setDark(!dark)}
    >
      <AnimatePresence initial={false} mode="wait">
        <motion.span
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={turned}
          initial={turned}
          key={dark ? 'dark' : 'light'}
        >
          <Icon aria-hidden="true" className="size-4.5" />
        </motion.span>
      </AnimatePresence>
    </Button>
  );
}

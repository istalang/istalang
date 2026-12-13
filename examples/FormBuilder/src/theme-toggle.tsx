/**
 * Light or dark: the page starts as the system prefers and the toggle switches it, for the page's
 * life. The mode is this component's state, and the `.dark` class on the document, which the
 * renderer's theme reads (renderer.css), is derived from it, before the page paints.
 */

import { Moon, Sun } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useLayoutEffect, useState } from 'react';

const texts = { toDark: 'Switch to dark mode', toLight: 'Switch to light mode' } as const;

const turned = { opacity: 0, rotate: -90, scale: 0.6 } as const;

export function ThemeToggle(): ReactNode {
  const [dark, setDark] = useState(
    () => globalThis.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);
  const Icon = dark ? Moon : Sun;
  return (
    <button
      type="button"
      className="relative grid size-10 place-items-center overflow-hidden rounded-full border border-fb-line bg-fb-surface/70 text-fb-ink shadow-sm backdrop-blur outline-none transition-colors hover:bg-fb-surface focus-visible:ring-4 focus-visible:ring-fb-accent/25"
      aria-label={dark ? texts.toLight : texts.toDark}
      title={dark ? texts.toLight : texts.toDark}
      onClick={() => setDark(!dark)}
    >
      <AnimatePresence initial={false} mode="wait">
        <motion.span
          key={dark ? 'dark' : 'light'}
          initial={turned}
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={turned}
        >
          <Icon aria-hidden={true} className="size-4.5" />
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

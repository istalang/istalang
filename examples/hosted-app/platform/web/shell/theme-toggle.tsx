/** The theme's toggle: a sun or a moon, turning as the theme (theme.ts) switches. */

import { Moon, Sun } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { Button } from 'react-aria-components';
import { focusRing } from '../../../uikit/actions/button/button.tsx';
import { usePace } from '../../../uikit/kit/styling/motion.ts';
import type { Theme } from './theme.ts';

const turned = { opacity: 0, rotate: -90, scale: 0.6 } as const;

export function ThemeToggle({ theme }: { readonly theme: Theme }): ReactNode {
  const label = theme.dark ? 'Switch to light mode' : 'Switch to dark mode';
  const Icon = theme.dark ? Moon : Sun;
  const pace = usePace('--dur-fast', '--ease-out');
  return (
    <Button
      aria-label={label}
      className={`grid size-9 shrink-0 place-items-center overflow-hidden rounded-full text-shell-ink-2 transition-colors hover:bg-shell-hover hover:text-shell-ink ${focusRing}`}
      onPress={theme.toggle}
    >
      <AnimatePresence initial={false} mode="wait">
        <motion.span
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={turned}
          initial={turned}
          key={theme.dark ? 'dark' : 'light'}
          transition={pace}
        >
          <Icon aria-hidden="true" className="size-4.5" />
        </motion.span>
      </AnimatePresence>
    </Button>
  );
}

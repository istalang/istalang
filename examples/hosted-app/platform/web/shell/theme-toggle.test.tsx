/**
 * @vitest-environment happy-dom
 *
 * The theme: it starts from the theme the document has (index.html set it from the system),
 * switches the document to chysta's dark theme and back, and is one state however many toggles
 * show it (the sidebar's and the drawer's), each naming what pressing it does.
 */

import { cleanup, fireEvent, screen as page, render, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { instantMotion } from '../../../uikit/kit/styling/motion.test-kit.ts';
import { useTheme } from './theme.ts';
import { ThemeToggle } from './theme-toggle.tsx';

instantMotion();

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.theme;
});

const theme = () => document.documentElement.dataset.theme;

/**
 * One theme shown by two toggles, as the shell shows it in its sidebar and its drawer: the toggles
 * drawn again from the theme as it is now, after each press.
 */
function twoToggles() {
  const { result } = renderHook(useTheme);
  const toggles = () => (
    <>
      <ThemeToggle theme={result.current} />
      <ThemeToggle theme={result.current} />
    </>
  );
  const { rerender } = render(toggles());
  const press = (name: string, which: number) => {
    fireEvent.click(page.getAllByRole('button', { name })[which] as Element);
    rerender(toggles());
  };
  return { press };
}

describe('the theme', () => {
  it('switches a light page to dark and back', () => {
    const { press } = twoToggles();
    press('Switch to dark mode', 0);
    expect(theme()).toBe('dark');
    press('Switch to light mode', 0);
    expect(theme()).toBeUndefined();
  });

  it('shows every toggle the one theme, whichever was pressed', () => {
    twoToggles().press('Switch to dark mode', 1);
    expect(page.getAllByRole('button', { name: 'Switch to light mode' })).toHaveLength(2);
  });

  it('starts from the dark theme the page was opened in', () => {
    document.documentElement.dataset.theme = 'dark';
    twoToggles();
    expect(page.getAllByRole('button', { name: 'Switch to light mode' })).toHaveLength(2);
    expect(theme()).toBe('dark');
  });
});

/**
 * @vitest-environment happy-dom
 *
 * The theme toggle: it starts from the theme the document has (index.html set it from the system),
 * switches the document to chysta's dark theme and back, and names what pressing it does.
 */

import { cleanup, fireEvent, screen as page, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { instantMotion } from '../../../uikit/kit/styling/motion.test-kit.ts';
import { ThemeToggle } from './theme-toggle.tsx';

instantMotion();

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.theme;
});

const theme = () => document.documentElement.dataset.theme;

describe('the theme toggle', () => {
  it('switches a light page to dark and back', () => {
    render(<ThemeToggle />);
    fireEvent.click(page.getByRole('button', { name: 'Switch to dark mode' }));
    expect(theme()).toBe('dark');
    fireEvent.click(page.getByRole('button', { name: 'Switch to light mode' }));
    expect(theme()).toBeUndefined();
  });

  it('starts from the dark theme the page was opened in', () => {
    document.documentElement.dataset.theme = 'dark';
    render(<ThemeToggle />);
    expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeTruthy();
    expect(theme()).toBe('dark');
  });
});

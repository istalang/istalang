/**
 * @vitest-environment happy-dom
 *
 * The stage: the page in one card, which is the size-class container the page reads; opening
 * another page replaces the card's page (the one before leaves), and redrawing the same page keeps
 * its card.
 */

import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { instantMotion } from '../../../uikit/kit/styling/motion.test-kit.ts';
import { SIZE_CLASS } from '../../../uikit/kit/styling/size-class.ts';
import { Stage } from './stage.tsx';

instantMotion();

afterEach(cleanup);

const CHAT = 'Chat page';
const LAYOUT = 'Layout page';

/** The card the page shows in: the element holding the page's text. */
const cardOf = (container: HTMLElement, text: string) =>
  [...container.querySelectorAll('div')].find(
    (each) => each.textContent === text && each.classList.contains(SIZE_CLASS),
  );

describe('the stage', () => {
  it('shows the page in one card that sets the size class', () => {
    const { container } = render(<Stage opened="Chat">{CHAT}</Stage>);
    expect(cardOf(container, CHAT)).toBeDefined();
  });

  it('replaces the page when another opens, and keeps the card while the same one redraws', async () => {
    const { container, rerender } = render(<Stage opened="Chat">{CHAT}</Stage>);
    const card = cardOf(container, CHAT);
    rerender(<Stage opened="Chat">{CHAT}</Stage>);
    expect(cardOf(container, CHAT)).toBe(card);
    rerender(<Stage opened="kitchen/layout">{LAYOUT}</Stage>);
    await waitFor(() => expect(cardOf(container, LAYOUT)).toBeDefined());
    expect(cardOf(container, CHAT)).toBeUndefined();
  });
});

/**
 * @vitest-environment happy-dom
 *
 * A view and the modal over it, as the page draws them (view-drawing.tsx) from what the views sent
 * the screen (screen.ts): the modal's own view in the kit's dialog, which the person closes.
 */

import { act, cleanup, fireEvent, screen as page, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Executor } from '../../host/executor/executor.ts';
import type { Message } from '../../host/executor/messages.ts';
import { button } from '../../uikit/drawing.test-kit.tsx';
import { screenOf } from './screen.ts';
import { ViewDrawing } from './view-drawing.tsx';

afterEach(cleanup);

/** An executor's screen end alone: what views send it, and what it sends them, recorded. */
function screenEnd() {
  let deliver: (message: Message) => void = () => undefined;
  const sent: Message[] = [];
  const executor = {
    listen: (_name: string, listener: (message: Message) => void) => {
      deliver = listener;
      return () => undefined;
    },
    send: (message: Message) => {
      sent.push(message);
    },
    idle: () => Promise.resolve(),
  } as unknown as Executor;
  const screen = screenOf(executor);
  const draws = (from: string, body: unknown) => act(() => deliver({ to: 'screen', from, body }));
  return { screen, sent, draws };
}

describe('a view drawn by the page', () => {
  it('draws the modal its output names in a dialog over it, and dismisses it when closed', async () => {
    const { screen, sent, draws } = screenEnd();
    render(<ViewDrawing name="view" screen={screen} />);
    await draws('view', {
      drawing: button('Ask'),
      covered: { view: 'view/1', title: 'Ask', description: 'Pick one', size: { _type: 'Sm' } },
    });
    await draws('view/1', { drawing: button('Seven'), covered: null });
    const dialog = page.getByRole('dialog');
    expect(dialog.textContent).toContain('Ask');
    expect(dialog.textContent).toContain('Pick one');
    fireEvent.click(page.getByRole('button', { name: 'Seven' }));
    fireEvent.click(page.getByRole('button', { name: 'Close' }));
    expect(sent.map(({ to, body }) => [to, (body as { _type: string })._type])).toEqual([
      ['view', 'Opened'],
      ['view/1', 'Opened'],
      ['view/1', 'Event'],
      ['view/1', 'Dismissed'],
    ]);
  });

  it('draws no dialog over a view no modal covers', async () => {
    const { screen, draws } = screenEnd();
    render(<ViewDrawing name="view" screen={screen} />);
    await draws('view', { drawing: button('Ask'), covered: null });
    expect(page.queryByRole('dialog')).toBeNull();
  });
});

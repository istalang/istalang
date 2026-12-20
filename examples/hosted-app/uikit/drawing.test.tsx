/**
 * @vitest-environment happy-dom
 *
 * A drawing drawn by the kit's React side: its nested nodes, each by its component's view, what a
 * person does handed on with the field path it lands on (in a slot as in children), what an input
 * hands on held to its bounds, typed text echoed while edits settle, and the drawing read as text.
 * A table of views leaving a component out fails to compile.
 */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Node } from './components.ts';
import { button, card, drawn, frame, numberInput } from './drawing.test-kit.tsx';
import { DrawingView, textOf, UIS } from './drawing.tsx';

afterEach(cleanup);

const days = (value: bigint, error: string | null = null): Node =>
  numberInput({ value, error, max: 26n });

const leave = (value: bigint, error: string | null = null): Node =>
  card({
    title: 'Leave',
    actions: [button('Help')],
    children: [
      days(value, error),
      {
        _type: 'Row',
        gap: { _type: 'Sm' },
        align: { _type: 'Center' },
        justify: { _type: 'Start' },
        wrap: true,
        children: [button('Send')],
      },
    ],
  });

const TYPED_DAYS = 12n;
const SLOT_DAYS = 7n;
const FEW_DAYS = 3n;

const buttonNamed = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('a drawing drawn', () => {
  it('draws its nodes from the root, slots and children in order', () => {
    const { container } = drawn(leave(1n));
    expect(screen.getByRole('heading').textContent).toBe('Leave');
    expect(container.textContent).toBe(['Leave', 'Help', 'Days', 'Send'].join(''));
  });

  it("hands on an edit at its editable's path, a number input only whole numbers", () => {
    const { edit } = drawn(leave(1n));
    fireEvent.change(screen.getByLabelText('Days'), { target: { value: String(TYPED_DAYS) } });
    fireEvent.change(screen.getByLabelText('Days'), { target: { value: '1.5' } });
    expect(edit.mock.calls).toEqual([['/children/0/value', TYPED_DAYS]]);
  });

  it("hands on an edit at its editable's path in a slot that is not the trailing block", () => {
    const { edit } = drawn(card({ footer: [numberInput()] }));
    fireEvent.change(screen.getByLabelText('Days'), { target: { value: '7' } });
    expect(edit.mock.calls).toEqual([['/footer/0/value', SLOT_DAYS]]);
  });

  it("hands on a press at its action's path, in a slot as in children", () => {
    const { press } = drawn(leave(1n));
    fireEvent.click(buttonNamed('Send'));
    fireEvent.click(buttonNamed('Help'));
    expect(press.mock.calls).toEqual([['/children/1/children/0/press'], ['/actions/0/press']]);
  });

  it('shows the error its view gives an input, and blocks no button for it', () => {
    drawn(leave(1n, 'Too few'));
    expect(screen.getByText('Too few')).toBeDefined();
    expect(buttonNamed('Send').disabled).toBe(false);
  });

  it('has a view for every component, or fails to compile', () => {
    const { When: _left, ...partial } = UIS;
    // @ts-expect-error A table leaving a component out (When) is no table of every view.
    const missing: typeof UIS = partial;
    expect(missing).toBeDefined();
  });
});

describe('an input typed into while drawings answer it', () => {
  it('shows what is typed until every edit settles, then the drawn value, whatever it looks like', async () => {
    const field = (value: string): Node => ({
      _type: 'TextInput',
      ...frame,
      label: 'Reason',
      value,
      kind: { _type: 'Text' },
      placeholder: null,
      maxLength: null,
      search: false,
    });
    const settling: (() => void)[] = [];
    const edit = vi.fn<(path: string, value: unknown) => Promise<unknown>>(() => {
      const { promise, resolve } = Promise.withResolvers<void>();
      settling.push(resolve);
      return promise;
    });
    const press = vi.fn<(path: string) => void>();
    const shown = (value: string) => (
      <DrawingView actions={{ edit, press }} drawing={field(value)} />
    );
    const { rerender } = render(shown(''));
    const reason = () => (screen.getByLabelText('Reason') as HTMLInputElement).value;
    for (const typed of ['h', 'he', 'hel']) {
      fireEvent.change(screen.getByLabelText('Reason'), { target: { value: typed } });
    }
    rerender(shown('h'));
    expect(reason()).toBe('hel');
    rerender(shown('Hel'));
    expect(reason()).toBe('hel');
    await act(async () => {
      for (const settle of settling) {
        settle();
      }
      await Promise.resolve();
    });
    expect(reason()).toBe('Hel');
  });
});

describe('a drawing read as text', () => {
  it('reads its nodes in order, slots too, containers as nothing, inputs with their errors', () => {
    expect(textOf(leave(FEW_DAYS, 'Too few'))).toBe(
      '### Leave | <Help> | Days=3 (Too few) | <Send>',
    );
  });

  it('reads a hidden when as nothing', () => {
    const hidden: Node = { _type: 'When', shown: false, children: [] };
    expect(
      textOf({
        _type: 'Stack',
        gap: { _type: 'Md' },
        align: { _type: 'Stretch' },
        children: [hidden],
      }),
    ).toBe('');
  });
});

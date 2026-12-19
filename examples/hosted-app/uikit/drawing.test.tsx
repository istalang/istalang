/**
 * @vitest-environment happy-dom
 *
 * A drawing drawn by the kit's React side: its nested nodes, each by its component's view, what a
 * person does handed on with the field path it lands on, inputs' errors blocking a checking button,
 * typed text echoed while edits settle, and the drawing read as text. A table of views leaving a
 * component out fails to compile.
 */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Node } from './components.ts';
import { DrawingView, textOf, UIS } from './drawing.tsx';

afterEach(cleanup);

const days = (value: bigint): Node => ({
  _type: 'NumberField',
  label: 'Days',
  value,
  min: null,
  max: 26n,
});

const leave = (value: bigint): Node => ({
  _type: 'Card',
  title: 'Leave',
  children: [
    days(value),
    {
      _type: 'Row',
      children: [
        { _type: 'Button', label: 'Send', press: true, tone: { _type: 'Info' }, checks: true },
        { _type: 'Button', label: 'Help', press: true, tone: { _type: 'Neutral' }, checks: false },
      ],
    },
  ],
});

const TYPED_DAYS = 12n;
/** Days within the field's bounds, and past its most. */
const FEW_DAYS = 3n;
const TOO_MANY_DAYS = 30n;

function drawn(drawing: Node) {
  const edit = vi.fn<(path: string, value: unknown) => Promise<unknown>>(() => Promise.resolve());
  const press = vi.fn<(path: string) => void>();
  const { container } = render(<DrawingView actions={{ edit, press }} drawing={drawing} />);
  return { edit, press, container };
}

const buttonNamed = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('a drawing drawn', () => {
  it('draws its nodes from the root, children in order', () => {
    const { container } = drawn(leave(1n));
    expect(screen.getByRole('heading').textContent).toBe('Leave');
    expect(container.textContent).toBe(['Leave', 'Days', 'Send', 'Help'].join(''));
  });

  it("hands on an edit at its bind's path, a number field only whole numbers", () => {
    const { edit } = drawn(leave(1n));
    fireEvent.change(screen.getByLabelText('Days'), { target: { value: String(TYPED_DAYS) } });
    fireEvent.change(screen.getByLabelText('Days'), { target: { value: '1.5' } });
    expect(edit.mock.calls).toEqual([['/children/0/value', TYPED_DAYS]]);
  });

  it("hands on a press at its action's path", () => {
    const { press } = drawn(leave(1n));
    fireEvent.click(buttonNamed('Send'));
    expect(press.mock.calls).toEqual([['/children/1/children/0/press']]);
  });

  it('blocks a checking button while an input shows an error, and only a checking one', () => {
    drawn(leave(TOO_MANY_DAYS));
    expect(screen.getByText('At most 26')).toBeDefined();
    expect(buttonNamed('Send').disabled).toBe(true);
    expect(buttonNamed('Help').disabled).toBe(false);
    cleanup();
    drawn(leave(FEW_DAYS));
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
      _type: 'TextField',
      label: 'Reason',
      value,
      lines: 1n,
      required: false,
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
  it('reads its nodes in order, containers as nothing, inputs with their errors', () => {
    expect(textOf(leave(TOO_MANY_DAYS))).toBe('# Leave | Days=30 (At most 26) | <Send> | <Help>');
  });

  it('reads a hidden when as nothing', () => {
    const hidden: Node = { _type: 'When', shown: false, children: [] };
    expect(textOf({ _type: 'Column', children: [hidden] })).toBe('');
  });
});

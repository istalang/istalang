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
import { DrawingView, textOf, UIS } from './drawing.tsx';

afterEach(cleanup);

/** What every input's frame holds, its label aside. */
const frame = {
  help: null,
  error: null,
  required: false,
  disabled: false,
  readOnly: false,
  span: { _type: 'Cell' },
} as const;

const days = (value: bigint, error: string | null = null): Node => ({
  _type: 'NumberInput',
  ...frame,
  label: 'Days',
  value,
  error,
  format: { _type: 'Number' },
  currency: null,
  min: 1n,
  max: 26n,
  step: 1n,
  unit: null,
  stepper: false,
});

const button = (label: string): Node => ({
  _type: 'Button',
  label,
  press: true,
  variant: { _type: 'Secondary' },
  size: { _type: 'Md' },
  icon: null,
  loading: false,
  disabled: false,
});

const leave = (value: bigint, error: string | null = null): Node => ({
  _type: 'Card',
  title: 'Leave',
  description: null,
  actions: [button('Help')],
  footer: [],
  variant: { _type: 'Default' },
  press: null,
  loading: false,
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
const TITLE_LENGTH = 60;
const FEW_DAYS = 3n;
const PAST_MOST = '30';
const MOST_DAYS = 26n;

function drawn(drawing: Node) {
  const edit = vi.fn<(path: string, value: unknown) => Promise<unknown>>(() => Promise.resolve());
  const press = vi.fn<(path: string) => void>();
  const { container } = render(<DrawingView actions={{ edit, press }} drawing={drawing} />);
  return { edit, press, container };
}

const buttonNamed = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('a drawing drawn', () => {
  it('draws its nodes from the root, slots and children in order', () => {
    const { container } = drawn(leave(1n));
    expect(screen.getByRole('heading').textContent).toBe('Leave');
    expect(container.textContent).toBe(['Leave', 'Help', 'Days', 'Send'].join(''));
  });

  it("hands on an edit at its bind's path, a number input only whole numbers", () => {
    const { edit } = drawn(leave(1n));
    fireEvent.change(screen.getByLabelText('Days'), { target: { value: String(TYPED_DAYS) } });
    fireEvent.change(screen.getByLabelText('Days'), { target: { value: '1.5' } });
    expect(edit.mock.calls).toEqual([['/children/0/value', TYPED_DAYS]]);
  });

  it('holds a number typed past its most to its most', () => {
    const { edit } = drawn(leave(1n));
    fireEvent.change(screen.getByLabelText('Days'), { target: { value: PAST_MOST } });
    expect(edit.mock.calls).toEqual([['/children/0/value', MOST_DAYS]]);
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

  it('stops typing a text at its most length', () => {
    drawn({
      _type: 'TextInput',
      ...frame,
      label: 'Title',
      value: '',
      kind: { _type: 'Text' },
      placeholder: null,
      maxLength: BigInt(TITLE_LENGTH),
      search: false,
    });
    expect((screen.getByLabelText('Title') as HTMLInputElement).maxLength).toBe(TITLE_LENGTH);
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
    expect(textOf(leave(FEW_DAYS, 'Too few'))).toBe('# Leave | <Help> | Days=3 (Too few) | <Send>');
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

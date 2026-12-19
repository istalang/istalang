/**
 * @vitest-environment happy-dom
 *
 * The kit's nodes drawn as React elements: a flat drawing as its tree, each node by its view, and
 * what a person does handed on as the edit or press it is. A view table leaving a node type out
 * fails to compile.
 */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Json } from '../../bridge/contract.ts';
import type { Drawing, InputNode } from './nodes.ts';
import type { ByType } from './variants.ts';
import { DrawingView } from './views.tsx';

afterEach(cleanup);

const days: InputNode = {
  _type: 'NumberField',
  label: 'Days',
  value: 1,
  errors: [],
  min: null,
  max: 26,
};

const drawing: Drawing = {
  '': { _type: 'Card', title: 'Leave' },
  '/1': { _type: 'Row' },
  '/1/0': { _type: 'Button', label: 'Send', tone: { _type: 'Info' }, checks: true },
  '/0': days,
};

const TYPED_DAYS = 12;

function drawn() {
  const edit = vi.fn<(path: string, value: Json) => Promise<unknown>>(() => Promise.resolve());
  const press = vi.fn<(path: string) => void>();
  const { container } = render(<DrawingView actions={{ edit, press }} drawing={drawing} />);
  return { edit, press, container };
}

describe('a drawing drawn', () => {
  it('draws its tree from the root, children in index order', () => {
    const { container } = drawn();
    expect(screen.getByRole('heading').textContent).toBe('Leave');
    expect(container.textContent).toBe('LeaveDaysSend');
  });

  it("hands on an edit with its input's path, a number field only whole numbers", () => {
    const { edit } = drawn();
    fireEvent.change(screen.getByLabelText('Days'), { target: { value: String(TYPED_DAYS) } });
    fireEvent.change(screen.getByLabelText('Days'), { target: { value: '1.5' } });
    expect(edit.mock.calls).toEqual([['/0', TYPED_DAYS]]);
  });

  it("hands on a press with the button's path", () => {
    const { press } = drawn();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(press.mock.calls).toEqual([['/1/0']]);
  });

  it('has a view for every node type, or fails to compile', () => {
    // @ts-expect-error A table leaving a node type out (Fragment) is no table of every view.
    const partial: ByType<Node, string> = {
      TextField: String,
      DateField: String,
      NumberField: String,
      Toggle: String,
      Button: String,
      Badge: String,
      Stat: String,
      Heading: String,
      Text: String,
      Card: String,
      Section: String,
      Table: String,
      Row: String,
      Column: String,
      TableRow: String,
      Closed: String,
    };
    expect(partial).toBeDefined();
  });
});

describe('an input typed into while drawings answer it', () => {
  it('shows what is typed until every edit settles, then the drawn value, whatever it looks like', async () => {
    const field = (value: string): Drawing => ({
      '': { _type: 'TextField', label: 'Reason', value, errors: [], lines: 1 },
    });
    const settling: (() => void)[] = [];
    const edit = vi.fn<(path: string, value: Json) => Promise<unknown>>(() => {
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

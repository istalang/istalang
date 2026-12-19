/**
 * @vitest-environment happy-dom
 *
 * A form as a person meets it: its form-wide errors first, as an alert; its fields in two columns
 * from a regular box up only when it asks for two, a field spanning `Full` taking the row; its
 * actions' presses handed on at their slot path. Real widths are the human's dev-server check
 * (happy-dom does no layout), so the columns are checked by their container-width classes.
 */

import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { button, drawn, numberInput } from '../../drawing.test-kit.tsx';
import { textOf } from '../../drawing.tsx';

afterEach(cleanup);

const NOTES = 7n;

const form = (over: Partial<Extract<Node, { _type: 'Form' }>> = {}): Node => ({
  _type: 'Form',
  columns: 2n,
  errors: [],
  actions: [button('Send')],
  children: [numberInput(), numberInput({ label: 'Notes', span: { _type: 'Full' } })],
  ...over,
});

const cellsOf = (container: HTMLElement) =>
  [...(container.querySelector('.grid')?.children ?? [])].map((cell) => cell.className);

describe('a form', () => {
  it('draws its form-wide errors above its fields, as an alert', () => {
    drawn(form({ errors: ['Two requests overlap'] }));
    expect(screen.getByRole('alert').textContent).toBe('Two requests overlap');
  });

  it("reads as its errors, then what it nests in its props' order: actions, then fields", () => {
    const node = form({ errors: ['Overlap'] });
    expect(textOf(node)).toBe('! Overlap | <Send> | Days=5 | Notes=5');
  });

  it('sets two columns from a regular box up, a Full field taking the row', () => {
    const { container } = drawn(form());
    expect(container.querySelector('.grid')?.className).toContain('@regular:grid-cols-2');
    expect(cellsOf(container)).toEqual([
      expect.not.stringContaining('col-span'),
      '@regular:col-span-2',
    ]);
  });

  it('keeps one column when it asks for one, whatever its fields span', () => {
    const { container } = drawn(form({ columns: 1n }));
    expect(container.querySelector('.grid')?.className).not.toContain('grid-cols-2');
    expect(cellsOf(container).join(' ')).not.toContain('col-span');
  });

  it('hands on its actions and its fields at their paths', () => {
    const { press, edit } = drawn(form());
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: String(NOTES) } });
    expect(press.mock.calls).toEqual([['/actions/0/press']]);
    expect(edit.mock.calls).toEqual([['/children/1/value', NOTES]]);
  });
});

/**
 * @vitest-environment happy-dom
 *
 * What the kit's inputs and table hand on to the view, seen through the drawing as a person meets
 * it: an input in a non-trailing slot is edited at its slot path and read by `textOf`; number and
 * date inputs hold what they hand on within their bounds; a text area stops at its length; boolean
 * inputs bind `value`; a table's selection toggles its row ids, its actions showing only while a
 * selection exists.
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Node } from './components.ts';
import { DrawingView, textOf } from './drawing.tsx';

afterEach(cleanup);

const TYPED = 7n;
const NOTES_LENGTH = 20;
const TOP = 10n;
const STEPPED_DOWN = 6n;

const frame = {
  help: null,
  error: null,
  required: false,
  disabled: false,
  readOnly: false,
  span: { _type: 'Cell' },
} as const;

const number = (over: Partial<Extract<Node, { _type: 'NumberInput' }>> = {}): Node => ({
  _type: 'NumberInput',
  ...frame,
  label: 'Days',
  value: 5n,
  format: { _type: 'Number' },
  currency: null,
  min: 1n,
  max: 10n,
  step: 3n,
  unit: null,
  stepper: true,
  ...over,
});

const date = (over: Partial<Extract<Node, { _type: 'DatePicker' }>> = {}): Node => ({
  _type: 'DatePicker',
  ...frame,
  label: 'Day',
  value: '2026-03-10',
  mode: { _type: 'Date' },
  min: '2026-03-02',
  max: '2026-03-27',
  noWeekends: false,
  ...over,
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

const card = (over: Partial<Extract<Node, { _type: 'Card' }>>): Node => ({
  _type: 'Card',
  title: 'Box',
  description: null,
  actions: [],
  footer: [],
  variant: { _type: 'Default' },
  press: null,
  loading: false,
  children: [],
  ...over,
});

function drawn(drawing: Node) {
  const edit = vi.fn<(path: string, value: unknown) => Promise<unknown>>(() => Promise.resolve());
  const press = vi.fn<(path: string) => void>();
  render(<DrawingView actions={{ edit, press }} drawing={drawing} />);
  return { edit, press };
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('an input in a slot that is not the trailing block', () => {
  const inSlot = card({ footer: [number({ value: 4n })], children: [button('Go')] });

  it('is edited at its slot path', () => {
    const { edit } = drawn(inSlot);
    type('Days', '7');
    expect(edit.mock.calls).toEqual([['/footer/0/value', TYPED]]);
  });

  it('is read by textOf, after the title and in the order of the card props', () => {
    expect(textOf(inSlot)).toBe('# Box | Days=4 | <Go>');
  });
});

describe('a number input', () => {
  it('hands on the lower bound for a number typed below it', () => {
    const { edit } = drawn(number());
    type('Days', '-4');
    expect(edit.mock.calls).toEqual([['/value', 1n]]);
  });

  it('steps by its step and stops at its bounds', () => {
    const { edit } = drawn(number({ value: 9n }));
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Less' }));
    expect(edit.mock.calls).toEqual([
      ['/value', TOP],
      ['/value', STEPPED_DOWN],
    ]);
  });
});

describe('a date picker', () => {
  it('hands on the bound for a day typed outside min and max', () => {
    const { edit } = drawn(date());
    type('Day', '2026-02-01');
    type('Day', '2026-04-30');
    type('Day', '2026-03-12');
    expect(edit.mock.calls).toEqual([
      ['/value', '2026-03-02'],
      ['/value', '2026-03-27'],
      ['/value', '2026-03-12'],
    ]);
  });

  it('hands on no weekend day when weekends are refused', () => {
    const { edit } = drawn(date({ noWeekends: true }));
    type('Day', '2026-03-14');
    type('Day', '2026-03-13');
    expect(edit.mock.calls).toEqual([['/value', '2026-03-13']]);
  });

  it('hands on a range as an interval, each end held to the bounds', () => {
    const { edit } = drawn(date({ mode: { _type: 'Range' }, value: '2026-03-03/2026-03-05' }));
    type('Day to', '2026-09-09');
    expect(edit.mock.calls).toEqual([['/value', '2026-03-03/2026-03-27']]);
  });
});

describe('a text area', () => {
  it('stops typing at its maximum length', () => {
    drawn({
      _type: 'TextArea',
      ...frame,
      label: 'Notes',
      value: '',
      rows: 3n,
      placeholder: null,
      maxLength: BigInt(NOTES_LENGTH),
    });
    expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).maxLength).toBe(NOTES_LENGTH);
  });
});

describe('checkbox and switch', () => {
  it.each(['Checkbox', 'Switch'] as const)('a %s binds value, handing on the boolean', (type_) => {
    const { edit } = drawn({
      _type: type_,
      ...frame,
      label: 'On',
      value: false,
      description: null,
    });
    fireEvent.click(screen.getByLabelText('On'));
    expect(edit.mock.calls).toEqual([['/value', true]]);
  });
});

describe('a table with a selection', () => {
  const row = (id: string): Node => ({
    _type: 'TableRow',
    id,
    press: null,
    cells: [button(`open ${id}`)],
  });
  const table = (selected: string[]): Node => ({
    _type: 'Table',
    columns: [
      {
        header: 'Name',
        align: { _type: 'Start' },
        width: { _type: 'Auto' },
        priority: { _type: 'High' },
        sortable: false,
      },
    ],
    selection: selected,
    selectionActions: [button('Delete')],
    sort: null,
    page: null,
    pageSize: 25n,
    total: null,
    loading: false,
    empty: [],
    rows: [row('a'), row('b')],
  });

  it('toggles a row id in the ids selected, at the selection path', () => {
    const { edit } = drawn(table(['a']));
    fireEvent.click(screen.getByLabelText('Select b'));
    fireEvent.click(screen.getByLabelText('Select a'));
    expect(edit.mock.calls).toEqual([
      ['/selection', ['a', 'b']],
      ['/selection', []],
    ]);
  });

  it('routes a selection action at its slot path, shown only while rows are selected', () => {
    const { press } = drawn(table(['b']));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(press.mock.calls).toEqual([['/selectionActions/0/press']]);
    cleanup();
    drawn(table([]));
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });
});

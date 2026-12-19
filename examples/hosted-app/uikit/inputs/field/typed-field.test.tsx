/**
 * @vitest-environment happy-dom
 *
 * What the kit's inputs hand on to the view, seen through the drawing as a person meets it: number
 * and date inputs hold what they hand on within their bounds; a text input stops at its length;
 * boolean inputs bind `value`. How a drawing routes and reads as text: drawing.test.tsx.
 */

import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { drawn, frame, numberInput } from '../../drawing.test-kit.tsx';

afterEach(cleanup);

const NOTES_LENGTH = 20;
const TOP = 10n;
const STEPPED_DOWN = 6n;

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

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('a number input', () => {
  it('hands on the bound for a number typed past it', () => {
    const { edit } = drawn(numberInput());
    type('Days', '-4');
    type('Days', '30');
    expect(edit.mock.calls).toEqual([
      ['/value', 1n],
      ['/value', TOP],
    ]);
  });

  it('steps by its step and stops at its bounds', () => {
    const { edit } = drawn(numberInput({ value: 9n, step: 3n, stepper: true }));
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

describe('a text input', () => {
  it('stops typing at its maximum length', () => {
    drawn({
      _type: 'TextInput',
      ...frame,
      label: 'Notes',
      value: '',
      kind: { _type: 'Text' },
      placeholder: null,
      maxLength: BigInt(NOTES_LENGTH),
      search: false,
    });
    expect((screen.getByLabelText('Notes') as HTMLInputElement).maxLength).toBe(NOTES_LENGTH);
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

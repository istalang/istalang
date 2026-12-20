/**
 * @vitest-environment happy-dom
 *
 * What a date picker hands on: a day picked in its calendar, held to its bounds and its weekends
 * (the calendar keeps them off), a range as an interval; and the rule it holds a typed day to,
 * which happy-dom can't type (date-picker.test-kit.tsx), checked on its own.
 */

import { parseDate } from '@internationalized/date';
import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { drawn, frame } from '../../drawing.test-kit.tsx';
import { openCalendar, pressDay } from './date-picker.test-kit.tsx';
import { pickedOf } from './date-picker.tsx';

afterEach(cleanup);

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

const LOCALE = 'en-US';

describe('a date picker', () => {
  it('hands on the day picked in its calendar', async () => {
    const { edit } = drawn(date());
    pressDay(await openCalendar('Day'), '2026-03-12');
    expect(edit.mock.calls).toEqual([['/value', '2026-03-12']]);
  });

  it('keeps days past its bounds and, when refused, weekends off in its calendar', async () => {
    drawn(date({ noWeekends: true }));
    const calendar = await openCalendar('Day');
    const saturday = pressDay(calendar, '2026-03-14');
    const past = pressDay(calendar, '2026-03-30');
    expect([saturday, past].map((cell) => cell.getAttribute('aria-disabled'))).toEqual([
      'true',
      'true',
    ]);
  });

  it('hands on a range as an interval', async () => {
    const { edit } = drawn(date({ mode: { _type: 'Range' }, value: '' }));
    const calendar = await openCalendar('Day');
    pressDay(calendar, '2026-03-03');
    pressDay(calendar, '2026-03-05');
    expect(edit.mock.calls).toEqual([['/value', '2026-03-03/2026-03-05']]);
  });
});

describe('what a date picker hands on of a typed day', () => {
  const hand = pickedOf({ min: '2026-03-02', max: '2026-03-27', noWeekends: true }, LOCALE);

  it('is the bound for a day outside min and max', () => {
    expect([hand(parseDate('2026-02-02')), hand(parseDate('2026-04-30'))]).toEqual([
      '2026-03-02',
      '2026-03-27',
    ]);
  });

  it('is nothing for a weekend day when weekends are refused, and empty for none', () => {
    expect([hand(parseDate('2026-03-14')), hand(parseDate('2026-03-13')), hand(null)]).toEqual([
      undefined,
      '2026-03-13',
      '',
    ]);
  });

  it('is nothing while its year is still being typed, whatever its bounds', () => {
    const open = pickedOf({ min: null, max: null, noWeekends: false }, LOCALE);
    expect(['0002-12-28', '0202-12-28', '2026-12-28'].map((day) => open(parseDate(day)))).toEqual([
      undefined,
      undefined,
      '2026-12-28',
    ]);
  });
});

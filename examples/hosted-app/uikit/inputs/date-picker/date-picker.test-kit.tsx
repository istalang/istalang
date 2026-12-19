/**
 * Picking a day in a date picker as a person does, through its calendar: the field's typed
 * segments can't be driven in happy-dom (react-aria's segments and happy-dom's selection events
 * call each other without end), so a test picks from the calendar, which is the same field's value.
 * For the drawing's tests and the page's (platform/web/app.slow.test.tsx).
 */

import { type CalendarDate, parseDate } from '@internationalized/date';
import { act, fireEvent, screen, within } from '@testing-library/react';

/** The language the test page reads dates in (happy-dom's). */
const LANGUAGE = 'en-US';

const MONTHS_A_YEAR = 12;

/** Any year, to name its months. */
const A_YEAR = 2000;

/** `A_YEAR`'s month `month` (from 0), in UTC. */
const firstOf = (month: number) => new Date(Date.UTC(A_YEAR, month, 1));

const MONTHS = Array.from({ length: MONTHS_A_YEAR }, (_, month) =>
  new Intl.DateTimeFormat(LANGUAGE, { month: 'long', timeZone: 'UTC' }).format(firstOf(month)),
);

/** A calendar heading's month ("January 2027") counted from year 0. */
const monthCount = (heading: string) => {
  const [name = '', year = ''] = heading.split(' ');
  return Number(year) * MONTHS_A_YEAR + MONTHS.indexOf(name);
};

/** `day`'s month counted from year 0. */
const monthCountOf = (day: CalendarDate) => day.year * MONTHS_A_YEAR + day.month - 1;

/** How a calendar cell's label names `day` ("March 12, 2026"). */
const dayName = (day: CalendarDate) =>
  new Intl.DateTimeFormat(LANGUAGE, { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(day.year, day.month - 1, day.day)),
  );

const OPEN_CALENDAR = /^Open the calendar/u;

/** Opens the calendar of the date field labelled `field` (`nth` of them, if several). */
export function openCalendar(field: string, nth = 0) {
  const group = screen.getAllByRole('group', { name: field })[nth];
  if (group === undefined) {
    throw new Error(`no date field ${field}`);
  }
  act(() => {
    fireEvent.click(within(group).getByRole('button', { name: OPEN_CALENDAR }));
  });
  return screen.findByRole('dialog');
}

/** Turns `calendar` to `day`'s month, a month at a time. */
function turnTo(calendar: HTMLElement, day: CalendarDate) {
  const heading = () => within(calendar).getByRole('heading').textContent ?? '';
  const distance = () => monthCountOf(day) - monthCount(heading());
  for (let turns = Math.abs(distance()); turns > 0; turns -= 1) {
    const arrow = calendar.querySelector(`[slot=${distance() > 0 ? 'next' : 'previous'}]`);
    if (arrow === null) {
      throw new Error('no month arrows');
    }
    act(() => {
      fireEvent.click(arrow);
    });
  }
}

/** Presses `iso`'s day in the open calendar, turning to its month first; the day's cell. */
export function pressDay(calendar: HTMLElement, iso: string) {
  const day = parseDate(iso);
  turnTo(calendar, day);
  const cell = within(calendar)
    .getAllByRole('button')
    .find((each) => each.getAttribute('aria-label')?.includes(dayName(day)));
  if (cell === undefined) {
    throw new Error(`no day ${iso}`);
  }
  act(() => {
    fireEvent.click(cell);
  });
  return cell;
}

/**
 * A date picker's view: react-aria's date field (typed segment by segment, in the reader's locale)
 * in the kit's control box, with a calendar to pick from in the kit's overlay (a sheet on a phone);
 * a range is one field and one range calendar, handed on as an ISO interval (`start/end`).
 *
 * - **What it hands on is held as a number input holds its bounds**: a day typed before `min` or
 *   after `max` is handed on as that bound (the calendar can't pick one: its days are off), and with
 *   `noWeekends` a weekend day isn't handed on at all (off in the calendar, marked invalid typed).
 * - A date and time is minutes, written as the browser's `datetime-local` was (`2026-03-10T09:30`).
 */

import {
  type CalendarDate,
  type CalendarDateTime,
  type DateValue,
  getLocalTimeZone,
  isWeekend,
  parseDate,
  parseDateTime,
  today,
} from '@internationalized/date';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { type ReactNode, useId } from 'react';
import {
  Button,
  Calendar,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  DateInput,
  DatePicker,
  DateRangePicker,
  DateSegment,
  Dialog,
  Group,
  Heading,
  RangeCalendar,
  useLocale,
} from 'react-aria-components';
import { buttonClass, focusRing, iconButtonClass } from '../../actions/button/button.tsx';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { Overlay } from '../../overlays/overlay.tsx';
import { clamp } from '../../values/clamp.ts';
import { Icon } from '../../values/icon/icon.tsx';
import { controlFrame, controlStates } from '../field/control.ts';
import { describedBy, Field, fixed, inputLine } from '../field/field.tsx';
import { datePicker } from './date-picker.schema.ts';

type Props = Drawn<typeof datePicker>;

const DAY_LENGTH = 10;
const MINUTE_LENGTH = 16;
const TODAY = 'Today';
/** Between a range's two ends. */
const RANGE_DASH = '–';

/** A date's day, `YYYY-MM-DD`, however much of a time follows it. */
const dayOf = (iso: string) => iso.slice(0, DAY_LENGTH);

/** `iso` as a date of its mode, or none when it is empty or no date. */
function parsed(iso: string, withTime: boolean): DateValue | null {
  if (iso === '') {
    return null;
  }
  try {
    return withTime ? parseDateTime(iso) : parseDate(dayOf(iso));
  } catch {
    return null;
  }
}

/** A day bound as the calendar takes it. */
const boundOf = (iso: string | null) => (iso === null ? null : parsed(iso, false));

/** A date as handed on: its day, or its day and time to the minute. */
const isoOf = (date: DateValue) =>
  date.toString().slice(0, 'hour' in date ? MINUTE_LENGTH : DAY_LENGTH);

/** What is handed on of a date picked or typed, if anything: within its bounds, none of a weekend's
 * when they're refused. */
export const pickedOf =
  ({ noWeekends, min, max }: Pick<Props, 'noWeekends' | 'min' | 'max'>, locale: string) =>
  (date: DateValue | null): string | undefined => {
    if (date === null) {
      return '';
    }
    const held = clamp(isoOf(date), min, max, dayOf);
    const day = parsed(held, false);
    return noWeekends && day !== null && isWeekend(day, locale) ? undefined : held;
  };

/** The calendar's month and its arrows. */
function MonthHeader() {
  const arrow = `${iconButtonClass('Ghost', 'Sm')} rtl:-scale-x-100`;
  return (
    <header className="flex items-center justify-between gap-2 pb-2">
      <Button className={arrow} slot="previous">
        <ChevronLeft aria-hidden="true" className="size-4" />
      </Button>
      <Heading className="font-semibold text-ink-1 text-sm" />
      <Button className={arrow} slot="next">
        <ChevronRight aria-hidden="true" className="size-4" />
      </Button>
    </header>
  );
}

/** A day of the calendar: picked filled, today outlined, a range's middle on the muted fill. */
const cellClass = `flex h-8 cursor-default items-center justify-center rounded-md text-sm tabular-nums outline-none data-outside-month:invisible data-hovered:bg-surface-container data-today:ring-1 data-today:ring-ink-2 data-today:ring-inset data-disabled:text-ink-4 data-unavailable:text-ink-4 data-unavailable:line-through data-selected:bg-ink-1 data-selected:font-semibold data-selected:text-canvas ${focusRing}`;

/** A range's days between its ends: on the muted fill, square, the ends kept as picked days. */
const rangeCellClass = `${cellClass} [&[data-selected]:not([data-selection-start]):not([data-selection-end])]:rounded-none [&[data-selected]:not([data-selection-start]):not([data-selection-end])]:bg-surface-container [&[data-selected]:not([data-selection-start]):not([data-selection-end])]:font-normal [&[data-selected]:not([data-selection-start]):not([data-selection-end])]:text-ink-1`;

/** The month's grid: weekday initials, then its days. */
function Days({ range }: { readonly range: boolean }) {
  return (
    <CalendarGrid className="w-full border-separate border-spacing-0.5">
      <CalendarGridHeader>
        {(day) => (
          <CalendarHeaderCell className="h-5.5 font-mono font-normal text-ink-2 text-micro">
            {day}
          </CalendarHeaderCell>
        )}
      </CalendarGridHeader>
      <CalendarGridBody>
        {(date) => <CalendarCell className={range ? rangeCellClass : cellClass} date={date} />}
      </CalendarGridBody>
    </CalendarGrid>
  );
}

/** The calendar a field opens: in the kit's overlay, `width` 284 wide (the design's). */
function Popup({ children }: { readonly children: ReactNode }) {
  return (
    <Overlay placement="bottom start">
      <Dialog className="flex w-71 max-w-full flex-col p-1.5 outline-none max-sm:w-full">
        {children}
      </Dialog>
    </Overlay>
  );
}

/** The field's box: its segments, then the button opening its calendar. */
function FieldBox({ props, children }: { readonly props: Props; readonly children: ReactNode }) {
  return (
    <Group className={controlFrame} {...controlStates(props)}>
      {children}
      <Button
        aria-label="Open the calendar"
        className={`-me-1 rounded-sm text-ink-2 hover:text-ink-1 ${focusRing}`}
      >
        <Icon className="size-4" name="Calendar" />
      </Button>
    </Group>
  );
}

/** The typed part of a field, a segment at a time; `slot` names a range's end. */
function Segments({ slot }: { readonly slot?: 'start' | 'end' }) {
  return (
    <DateInput
      className="flex min-w-0 items-center py-1.5 tabular-nums"
      {...(slot === undefined ? {} : { slot })}
    >
      {(segment) => (
        <DateSegment
          className="rounded-xs px-px outline-none data-focused:bg-ink-1 data-focused:text-canvas data-placeholder:text-ink-3 data-[type=literal]:px-0"
          segment={segment}
        />
      )}
    </DateInput>
  );
}

function DatePickerView(props: Props) {
  const { value, mode, min, max, noWeekends } = props;
  const id = useId();
  const { locale } = useLocale();
  const hand = pickedOf(props, locale);
  const shared = {
    ...describedBy(id, props),
    'aria-label': props.label,
    isDisabled: props.disabled,
    isReadOnly: props.readOnly,
    minValue: boundOf(min),
    maxValue: boundOf(max),
    className: 'flex flex-col',
    ...(noWeekends ? { isDateUnavailable: (date: DateValue) => isWeekend(date, locale) } : {}),
  };
  const send = (iso: string | undefined) => (iso === undefined ? undefined : value.edit(iso));
  if (mode._type === 'Range') {
    const [start = '', end = ''] = value.value.split('/');
    const from = parsed(start, false);
    const to = parsed(end, false);
    return (
      <Field frame={props} id={id}>
        <DateRangePicker
          {...shared}
          onChange={(picked) => {
            const [first, last] = [hand(picked?.start ?? null), hand(picked?.end ?? null)];
            if (first !== undefined && last !== undefined) {
              value.edit(first === '' && last === '' ? '' : `${first}/${last}`);
            }
          }}
          value={from === null || to === null ? null : { start: from, end: to }}
        >
          <FieldBox props={props}>
            <span className="flex flex-1 flex-wrap items-center gap-x-1.5">
              <Segments slot="start" />
              <span aria-hidden="true">{RANGE_DASH}</span>
              <Segments slot="end" />
            </span>
          </FieldBox>
          <Popup>
            <RangeCalendar className="flex flex-col">
              <MonthHeader />
              <Days range={true} />
            </RangeCalendar>
          </Popup>
        </DateRangePicker>
      </Field>
    );
  }
  const withTime = mode._type === 'DateTime';
  return (
    <Field frame={props} id={id}>
      <DatePicker<CalendarDate | CalendarDateTime>
        {...shared}
        {...(withTime ? { granularity: 'minute' as const } : {})}
        onChange={(picked) => send(hand(picked))}
        value={parsed(value.value, withTime) as CalendarDate | CalendarDateTime | null}
      >
        <FieldBox props={props}>
          <span className="flex flex-1 items-center">
            <Segments />
          </span>
        </FieldBox>
        <Popup>
          <Calendar className="flex flex-col">
            <MonthHeader />
            <Days range={false} />
          </Calendar>
          {fixed(props) ? null : (
            <footer className="flex justify-end border-hairline border-t pt-2">
              <Button
                className={buttonClass('Ghost', 'Sm')}
                onPress={() => send(hand(today(getLocalTimeZone())))}
                slot={null}
              >
                {TODAY}
              </Button>
            </footer>
          )}
        </Popup>
      </DatePicker>
    </Field>
  );
}

export const datePickerUi = uiOf(datePicker, {
  view: (props) => <DatePickerView {...props} />,
  text: inputLine,
});

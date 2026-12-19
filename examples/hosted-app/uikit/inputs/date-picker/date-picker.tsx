/**
 * A date picker's view: the browser's date (or date and time) input, a day typed before `min` or
 * after `max` handed on as that bound, as a number input holds its bounds; a range is two of them,
 * handed on as an ISO interval (`start/end`). With `noWeekends`, a weekend day typed or picked isn't
 * handed on.
 */

import { type Drawn, uiOf } from '../../kit/ui.ts';
import { inputLine } from '../field/field.tsx';
import { TypedField } from '../field/typed-field.tsx';
import { datePicker } from './date-picker.schema.ts';

const SATURDAY = 6;
const DAY_LENGTH = 10;

/** A date's day, `YYYY-MM-DD`, however much of a time follows it. */
const dayOf = (iso: string) => iso.slice(0, DAY_LENGTH);

/** Whether the date at the start of `iso` falls on a weekend. */
const onWeekend = (iso: string) => {
  const day = new Date(`${dayOf(iso)}T00:00:00Z`).getUTCDay();
  return day === 0 || day === SATURDAY;
};

/** `typed` held within `min` and `max`, either of which may be none, compared by day. */
const clamped = (typed: string, min: string | null, max: string | null) => {
  if (min !== null && dayOf(typed) < dayOf(min)) {
    return min;
  }
  return max !== null && dayOf(typed) > dayOf(max) ? max : typed;
};

/** What is handed on of `typed`, if anything: within its bounds, none of a weekend's when they're
 * refused. */
const pickedOf =
  ({ noWeekends, min, max }: Pick<Drawn<typeof datePicker>, 'noWeekends' | 'min' | 'max'>) =>
  (typed: string) => {
    if (typed === '') {
      return { value: typed };
    }
    const held = clamped(typed, min, max);
    return noWeekends && onWeekend(held) ? undefined : { value: held };
  };

export const datePickerUi = uiOf(datePicker, {
  view: (props) => {
    const { value, mode } = props;
    const options = { ...props, maxLength: null, placeholder: null };
    if (mode._type !== 'Range') {
      return (
        <TypedField
          frame={props}
          options={{ ...options, type: mode._type === 'DateTime' ? 'datetime-local' : 'date' }}
          read={pickedOf(props)}
          shows={String}
          value={value}
        />
      );
    }
    const [start = '', end = ''] = value.value.split('/');
    const part = (index: 0 | 1, label: string) => (
      <TypedField
        frame={{ ...props, label: `${props.label} ${label}` }}
        options={{ ...options, type: 'date' }}
        read={pickedOf(props)}
        shows={String}
        value={{
          value: index === 0 ? start : end,
          edit: (picked) => value.edit(index === 0 ? `${picked}/${end}` : `${start}/${picked}`),
        }}
      />
    );
    return (
      <div className="flex gap-2">
        {part(0, 'from')}
        {part(1, 'to')}
      </div>
    );
  },
  text: inputLine,
});

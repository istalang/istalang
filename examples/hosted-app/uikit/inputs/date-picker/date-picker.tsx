/**
 * A date picker's view: the browser's date (or date and time) input, days outside `min`…`max` held
 * back; a range is two of them, handed on as an ISO interval (`start/end`). With `noWeekends`, a
 * weekend day typed or picked isn't handed on.
 */

import { uiOf } from '../../kit/ui.ts';
import { inputLine } from '../field.tsx';
import { TypedField } from '../typed-field.tsx';
import { datePicker } from './date-picker.schema.ts';

const SATURDAY = 6;

/** Whether the date at the start of `iso` falls on a weekend. */
const onWeekend = (iso: string) => {
  const day = new Date(`${iso.slice(0, 10)}T00:00:00Z`).getUTCDay();
  return day === 0 || day === SATURDAY;
};

/** What is handed on of `typed`, if anything: none of a weekend's, when they're refused. */
const pickedOf = (noWeekends: boolean) => (typed: string) =>
  noWeekends && typed !== '' && onWeekend(typed) ? undefined : { value: typed };

export const datePickerUi = uiOf(datePicker, {
  view: (props) => {
    const { value, mode, noWeekends } = props;
    const options = { ...props, maxLength: null, placeholder: null };
    if (mode._type !== 'Range') {
      return (
        <TypedField
          frame={props}
          options={{ ...options, type: mode._type === 'DateTime' ? 'datetime-local' : 'date' }}
          read={pickedOf(noWeekends)}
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
        read={pickedOf(noWeekends)}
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
  text: (node) => inputLine(node, node.value),
});

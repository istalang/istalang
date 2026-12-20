/**
 * A field whose control is a group of the browser's own choices (radios, checkboxes): the field
 * frame around it, the group (a fieldset) named by the frame's label and described by its note, each choice a
 * mark before its option (the kit's `markClass`, as a lone checkbox draws), off while the field is
 * fixed.
 *
 * - **`Fit` lays them side by side only while they fit** in one row, else stacks them (a radio
 *   group's Auto): measured, since only the drawn labels' widths say so, and measured again as the
 *   box resizes. Each choice is as wide as its label, so its width is the same in either layout.
 */

import { type ReactNode, type RefObject, useId, useLayoutEffect, useRef, useState } from 'react';
import { choiceKey } from '../../values/option/choice-value.ts';
import type { Option } from '../../values/option/option.tsx';
import { ChoiceRow } from '../field/choice-row.tsx';
import { markClass } from '../field/control.ts';
import { describedBy, Field, type FieldFrame, fixed } from '../field/field.tsx';

/** One option drawn as a choice: its mark, checked or not, and its label. */
export interface Choice {
  readonly option: Option;
  readonly checked: boolean;
  readonly change: (checked: boolean) => void;
}

/** How a group lays its choices out: its own classes, or in a row only while they fit. */
export type Arrangement = { readonly className: string } | 'Fit';

/** Both layouts carry the row's gap across, so measuring reads it whichever one shows (a column's
 * `column-gap` only parts flex lines, which a stack that doesn't wrap has none of). */
const GAPS = 'gap-x-5 gap-y-2.5';
const ROW = `flex flex-wrap ${GAPS}`;
const STACK = `flex flex-col items-start ${GAPS}`;

/** The group's classes: its own, or a row while its choices fit and a stack once they don't. */
const classOf = (arrangement: Arrangement, fits: boolean) => {
  if (arrangement !== 'Fit') {
    return arrangement.className;
  }
  return fits ? ROW : STACK;
};

/** Whether the choices in `group` fit in one row of its width. */
function useFitsInRow(group: RefObject<HTMLFieldSetElement | null>, measured: boolean) {
  const [fits, setFits] = useState(true);
  useLayoutEffect(() => {
    const box = group.current;
    if (!measured || box === null) {
      return;
    }
    const measure = () => {
      const gap = Number.parseFloat(getComputedStyle(box).columnGap);
      const widths = [...box.children].map((choice) => choice.getBoundingClientRect().width);
      const needed = widths.reduce((sum, width) => sum + width, 0) + gap * (widths.length - 1);
      setFits(needed <= box.clientWidth);
    };
    measure();
    const watching = new ResizeObserver(measure);
    watching.observe(box);
    return () => watching.disconnect();
  }, [group, measured]);
  return fits;
}

export function FieldGroup({
  frame,
  kind,
  arrangement,
  choices,
}: {
  readonly frame: FieldFrame;
  readonly kind: 'radio' | 'checkbox';
  readonly arrangement: Arrangement;
  readonly choices: readonly Choice[];
}): ReactNode {
  const id = useId();
  const { id: groupId, ...described } = describedBy(id, frame);
  const group = useRef<HTMLFieldSetElement>(null);
  const fits = useFitsInRow(group, arrangement === 'Fit');
  const className = classOf(arrangement, fits);
  return (
    <Field frame={frame} id={id}>
      <fieldset
        {...described}
        aria-label={frame.label}
        className={`m-0 min-w-0 border-0 p-0 ${className}`}
        id={groupId}
        ref={group}
      >
        {choices.map(({ option, checked, change }) => (
          <ChoiceRow
            control={
              <input
                checked={checked}
                className={markClass}
                disabled={fixed(frame)}
                name={groupId}
                onChange={(event) => change(event.target.checked)}
                required={kind === 'radio' && frame.required}
                type={kind}
                value={choiceKey(option.value)}
              />
            }
            key={choiceKey(option.value)}
            option={option}
          />
        ))}
      </fieldset>
    </Field>
  );
}

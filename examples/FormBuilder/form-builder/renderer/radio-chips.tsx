/**
 * One pick among choices, drawn as chips: native radios under the chip look, so the keyboard and
 * assistive tech get a radio group. A radio field and an inline variant's case picker both draw
 * one.
 */

import type { ReactNode } from 'react';
import { chip, cx } from './styles.ts';

interface Choice {
  readonly value: string;
  readonly label: string;
}

export function RadioChips({
  name,
  label,
  choices,
  picked,
  pick,
  vertical = false,
  invalid = false,
  disabled = false,
}: {
  /** The radios' group name: the node's key. */
  readonly name: string;
  readonly label: string | null;
  readonly choices: readonly Choice[];
  readonly picked: string | null;
  readonly pick: (choice: Choice) => void;
  readonly vertical?: boolean;
  readonly invalid?: boolean;
  readonly disabled?: boolean;
}): ReactNode {
  return (
    <div
      className={cx('flex gap-2', vertical ? 'flex-col items-start' : 'flex-wrap')}
      role="radiogroup"
      aria-label={label ?? undefined}
      aria-invalid={invalid}
    >
      {choices.map((choice) => (
        <label key={choice.value} className={chip}>
          <input
            type="radio"
            className="size-3.5 accent-fb-accent"
            name={name}
            checked={choice.value === picked}
            disabled={disabled}
            onChange={() => pick(choice)}
          />
          {choice.label}
        </label>
      ))}
    </div>
  );
}

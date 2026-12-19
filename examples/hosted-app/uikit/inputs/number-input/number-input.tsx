/**
 * A number input's view: it hands on whole numbers only, held within `min` and `max` (a number typed
 * past one hands on the bound), with − and + when `stepper`, and its unit, currency or `%` after it.
 */

import type { z } from 'zod';
import { uiOf } from '../../kit/ui.ts';
import { Icon } from '../../values/icon/icon.tsx';
import { fixed, inputLine } from '../field/field.tsx';
import { TypedField } from '../field/typed-field.tsx';
import { type numberFormat, numberInput } from './number-input.schema.ts';

/** A stepper's − and +: small square buttons in the control's row. */
const stepClass =
  'inline-flex size-10 shrink-0 items-center justify-center rounded-(--radius) border border-hairline-control text-ink-2 hover:bg-surface-container-low disabled:cursor-not-allowed disabled:opacity-45';

const wholeNumber = /^-?\d+$/u;

/** What a number of each format shows after it, given the input's currency. */
const suffixes: Readonly<
  Record<z.output<typeof numberFormat>['_type'], (currency: string | null) => string | null>
> = {
  Number: () => null,
  Currency: (currency) => currency,
  Percent: () => '%',
};

/** `value` held within `min` and `max`, either of which may be none. */
const clamped = (value: bigint, min: bigint | null, max: bigint | null): bigint => {
  const raised = min !== null && value < min ? min : value;
  return max !== null && raised > max ? max : raised;
};

export const numberInputUi = uiOf(numberInput, {
  view: (props) => {
    const { value, min, max, step, stepper, unit, currency, format } = props;
    const unchangeable = fixed(props);
    const by = (delta: bigint) => () => value.edit(clamped(value.value + delta, min, max));
    const suffix = unit ?? suffixes[format._type](currency);
    return (
      <TypedField
        frame={props}
        options={{
          ...props,
          type: 'number',
          maxLength: null,
          placeholder: null,
          min: min === null ? null : String(min),
          max: max === null ? null : String(max),
          before: stepper ? (
            <button
              aria-label="Less"
              className={stepClass}
              disabled={unchangeable}
              onClick={by(-step)}
              type="button"
            >
              <Icon name="Minus" />
            </button>
          ) : null,
          after: (
            <>
              {stepper ? (
                <button
                  aria-label="More"
                  className={stepClass}
                  disabled={unchangeable}
                  onClick={by(step)}
                  type="button"
                >
                  <Icon name="Plus" />
                </button>
              ) : null}
              {suffix === null ? null : <span className="text-ink-3">{suffix}</span>}
            </>
          ),
        }}
        read={(typed) =>
          wholeNumber.test(typed) ? { value: clamped(BigInt(typed), min, max) } : undefined
        }
        shows={String}
        value={value}
      />
    );
  },
  text: inputLine,
});

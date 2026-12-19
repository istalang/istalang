/**
 * A number input's view: it hands on whole numbers only, held within `min` and `max` (a number typed
 * past one hands on the bound), with − and + when `stepper`, and its unit, currency or `%` after it.
 */

import { Button } from 'react-aria-components';
import type { z } from 'zod';
import { buttonClass } from '../../actions/button/button.tsx';
import { uiOf } from '../../kit/ui.ts';
import { Icon } from '../../values/icon/icon.tsx';
import { fixed, inputLine } from '../field/field.tsx';
import { TypedField } from '../field/typed-field.tsx';
import { type numberFormat, numberInput } from './number-input.schema.ts';

/** A stepper's − and +: the kit's ghost buttons. */
const stepClass = `${buttonClass('Ghost', 'Md')} shrink-0 px-0 aspect-square`;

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
            <Button
              aria-label="Less"
              className={stepClass}
              isDisabled={unchangeable}
              onPress={by(-step)}
            >
              <Icon name="Minus" />
            </Button>
          ) : null,
          after: (
            <>
              {stepper ? (
                <Button
                  aria-label="More"
                  className={stepClass}
                  isDisabled={unchangeable}
                  onPress={by(step)}
                >
                  <Icon name="Plus" />
                </Button>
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

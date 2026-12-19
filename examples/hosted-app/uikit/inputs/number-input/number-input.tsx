/**
 * A number input's view: it hands on whole numbers only, held within `min` and `max` (a number typed
 * past one hands on the bound), with − and + when `stepper`, and its unit, currency or `%` after it,
 * inside its box.
 *
 * - **It shows its number grouped in the reader's locale** (`1,234,567`) and reads typing with or
 *   without the group separators, so it is a text field with a numeric keyboard: the browser's
 *   number field shows no grouping and draws a spinner the kit doesn't have.
 */

import { Button } from 'react-aria-components';
import type { z } from 'zod';
import { iconButtonClass } from '../../actions/button/button.tsx';
import { uiOf } from '../../kit/ui.ts';
import { clamp } from '../../values/clamp.ts';
import { Icon } from '../../values/icon/icon.tsx';
import { fixed, inputLine } from '../field/field.tsx';
import { TypedField } from '../field/typed-field.tsx';
import { type numberFormat, numberInput } from './number-input.schema.ts';

/** A stepper's − and +: the kit's small ghost icon buttons, inside the box at its ends. */
const stepClass = `${iconButtonClass('Ghost', 'Sm')} -mx-2`;

const wholeNumber = /^-?\d+$/u;

/** The reader's locale's numbers, and the separator it groups their digits with. */
const grouped = new Intl.NumberFormat();
/** A number large enough to be grouped, to read the separator off. */
const THOUSAND = 1000;
const GROUP = grouped.formatToParts(THOUSAND).find(({ type }) => type === 'group')?.value ?? ',';

/** What a person typed, as a whole number's digits. */
const digitsOf = (typed: string) => typed.split(GROUP).join('').trim();

/** What a number of each format shows after it, given the input's currency. */
const suffixes: Readonly<
  Record<z.output<typeof numberFormat>['_type'], (currency: string | null) => string | null>
> = {
  Number: () => null,
  Currency: (currency) => currency,
  Percent: () => '%',
};

export const numberInputUi = uiOf(numberInput, {
  view: (props) => {
    const { value, min, max, step, stepper, unit, currency, format } = props;
    const unchangeable = fixed(props);
    const by = (delta: bigint) => () => value.edit(clamp(value.value + delta, min, max));
    const suffix = unit ?? suffixes[format._type](currency);
    return (
      <TypedField
        frame={props}
        options={{
          ...props,
          type: 'text',
          inputMode: 'numeric',
          maxLength: null,
          placeholder: null,
          min: null,
          max: null,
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
              {suffix === null ? null : (
                <span className="shrink-0 text-ink-2 text-sm">{suffix}</span>
              )}
            </>
          ),
        }}
        read={(typed) =>
          wholeNumber.test(digitsOf(typed))
            ? { value: clamp(BigInt(digitsOf(typed)), min, max) }
            : undefined
        }
        shows={(shown) => grouped.format(shown)}
        value={value}
      />
    );
  },
  text: inputLine,
});

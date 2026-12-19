/**
 * A text input's view: the browser's input of its kind (`Phone` a `tel`), stopping at `maxLength`;
 * a search one draws the search icon and a clear button.
 */

import { Button } from 'react-aria-components';
import type { z } from 'zod';
import { buttonClass } from '../../actions/button/button.tsx';
import { uiOf } from '../../kit/ui.ts';
import { Icon } from '../../values/icon/icon.tsx';
import { inputLine } from '../field/field.tsx';
import { TypedField } from '../field/typed-field.tsx';
import { textInput, type textKind } from './text-input.schema.ts';

const inputTypes = {
  Text: 'text',
  Email: 'email',
  Phone: 'tel',
  Url: 'url',
  Password: 'password',
} as const satisfies Record<z.output<typeof textKind>['_type'], string>;

export const textInputUi = uiOf(textInput, {
  view: (props) => {
    const { value, kind, search } = props;
    return (
      <TypedField
        frame={props}
        options={{
          ...props,
          type: inputTypes[kind._type],
          before: search ? <Icon name="Search" /> : null,
          after:
            search && value.value !== '' ? (
              <Button
                aria-label="Clear"
                className={`${buttonClass('Ghost', 'Sm')} shrink-0 px-0 aspect-square`}
                onPress={() => value.edit('')}
              >
                <Icon name="X" />
              </Button>
            ) : null,
        }}
        read={(typed) => ({ value: typed })}
        shows={String}
        value={value}
      />
    );
  },
  text: inputLine,
});

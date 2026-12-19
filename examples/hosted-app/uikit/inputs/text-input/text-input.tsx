/**
 * A text input's view: the browser's input of its kind (`Phone` a `tel`), stopping at `maxLength`;
 * a search one draws the search icon and a clear button.
 */

import type { z } from 'zod';
import { uiOf } from '../../kit/ui.ts';
import { Icon } from '../../values/icon/icon.tsx';
import { inputLine } from '../field.tsx';
import { TypedField } from '../typed-field.tsx';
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
              <button aria-label="Clear" onClick={() => value.edit('')} type="button">
                <Icon name="X" />
              </button>
            ) : null,
        }}
        read={(typed) => ({ value: typed })}
        shows={String}
        value={value}
      />
    );
  },
  text: (node) => inputLine(node, node.value),
});

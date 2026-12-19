/**
 * A text input's view: the browser's input of its kind (`Phone` a `tel`), stopping at `maxLength`;
 * a search one draws the search icon and, once typed into, a clear inside its box.
 */

import type { z } from 'zod';
import { CloseButton } from '../../actions/glyph-buttons.tsx';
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
          before: search ? <Icon className="size-4 shrink-0 text-ink-2" name="Search" /> : null,
          after:
            search && value.value !== '' ? (
              <CloseButton compact={true} label="Clear" press={() => value.edit('')} />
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

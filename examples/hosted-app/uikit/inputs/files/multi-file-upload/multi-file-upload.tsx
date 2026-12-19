/** A multi-file upload's view: every file attached, a row each (files/file-upload/uploader.tsx). */

import { uiOf } from '../../../kit/ui.ts';
import { inputLine } from '../../field/field.tsx';
import { Uploader } from '../file-upload/uploader.tsx';
import { multiFileUpload } from './multi-file-upload.schema.ts';

export const multiFileUploadUi = uiOf(multiFileUpload, {
  view: ({ value, ...props }) => (
    <Uploader
      attach={(stored) => value.edit(stored)}
      attached={value.value}
      frame={{ ...props, value: value.value }}
      multiple={true}
      upload={props}
    />
  ),
  text: inputLine,
});

/** A file upload's view: one file attached or none (../uploader.tsx). */

import { uiOf } from '../../../kit/ui.ts';
import { asList } from '../../field/as-list.ts';
import { inputLine } from '../../field/field.tsx';
import { Uploader } from '../uploader.tsx';
import { fileUpload } from './file-upload.schema.ts';

export const fileUploadUi = uiOf(fileUpload, {
  view: ({ value, ...props }) => (
    <Uploader
      attached={asList(value)}
      frame={{ ...props, value: value.value }}
      multiple={false}
      upload={props}
    />
  ),
  text: inputLine,
});

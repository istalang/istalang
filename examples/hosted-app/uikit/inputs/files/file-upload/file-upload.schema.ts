/**
 * FileUpload's props and help (kit: FileUpload). `multiFileUpload` is its own component, since what
 * each binds differs.
 */

import { z } from 'zod';
import { defineComponent } from '../../../kit/schema.ts';
import { field, fieldDoc } from '../../field/field.schema.ts';
import { uploadProps } from '../upload-props.ts';

export const fileUpload = defineComponent(
  'FileUpload',
  {
    ...field(z.string().nullable()),
    ...uploadProps,
  },
  {
    doc: {
      shows:
        'A field for attaching one file: a dashed drop zone reading `Drop a file or browse`, with the types and size it takes printed under that, and below it a row for the file attached, its name, size and a remove button. With `UploadVariant.Button` the zone gives way to a small `Attach file` button, and `No file yet` beside it while empty.',
      behaves:
        "A file dropped or browsed for is uploaded at once, a row with a spinner standing for it meanwhile; the state then holds what the page's file store gave for it, a `String`, never the file, and the row shows its name and size. Another pick replaces the file attached, and its remove button clears it to `none`. A file of another type than `accept` or over `maxSize` isn't uploaded: its name shows under the zone in the danger tone with the reason, until the next pick. Dropping several files takes the first allowed one alone. The zone darkens while a file is dragged over it. `disabled` and `readOnly` turn off dropping and browsing and hide the remove button; they look alike.",
      use: 'A receipt, a photo or a quote: one file per field; for several, `multiFileUpload`. Use `UploadVariant.Button` where room is tight, such as a table cell or a short form.',
      notes:
        "Its store today is a stand-in that keeps nothing: the `String` encodes the file's name and size, which is enough to show the row again after a reload.",
      props: {
        ...fieldDoc,
        value:
          'The state holding what the file store gave for the file, as `state.bind()`; `none` while no file is attached.',
        disabled: 'Turns off dropping, browsing and removing.',
        readOnly:
          'Turns off dropping, browsing and removing, as `disabled` does, for a review step.',
        accept:
          'The types taken: an extension (`pdf` or `.pdf`), a kind (`image`, `audio`, `video`, `text` or `font`) or a MIME type (`image/png`); none takes anything. The zone names them as `PDF or image`.',
        maxSize:
          "The most bytes a file may hold (1 MB is 1,048,576); a bigger one isn't taken. The zone prints it as `up to 10 MB`.",
        variant: 'A drop zone, or one small button.',
      },
    },
  },
);

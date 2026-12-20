/**
 * MultiFileUpload's props and help (kit: FileUpload `multiple`); see fileUpload for why they are
 * two.
 */

import { z } from 'zod';
import { defineComponent } from '../../../kit/schema.ts';
import { field, fieldDoc } from '../../field/field.schema.ts';
import { uploadProps } from '../upload-props.ts';

export const multiFileUpload = defineComponent(
  'MultiFileUpload',
  {
    ...field(z.array(z.string())),
    ...uploadProps,
  },
  {
    doc: {
      shows:
        'A field for attaching several files: a dashed drop zone reading `Drop files or browse`, with the types and size each file may have printed under that, and below it a row for each file attached, its name, size and a remove button. With `UploadVariant.Button` the zone gives way to a small `Attach file` button, and `No file yet` beside it while empty.',
      behaves:
        "Each file dropped or browsed for is uploaded at once, a row with a spinner standing for it meanwhile; the state then holds what the page's file store gave for it, a `String`, never the file, appended to the list, and its row shows its name and size. A remove button takes its file out alone. Two picks in a row lose nothing. A file of another type than `accept` or over `maxSize` isn't uploaded: its name shows under the zone in the danger tone with the reason, until the next pick. The zone darkens while files are dragged over it. `disabled` and `readOnly` turn off dropping and browsing and hide the remove buttons; they look alike.",
      use: 'Attachments, quotes or an import: any number of files in one field; for exactly one, `fileUpload`. Use `UploadVariant.Button` where room is tight, such as a table cell or a short form.',
      notes:
        "Its store today is a stand-in that keeps nothing: each `String` encodes the file's name and size, which is enough to show the rows again after a reload.",
      props: {
        ...fieldDoc,
        value:
          'The state holding what the file store gave for each file, as `state.bind()`, in the order attached.',
        disabled: 'Turns off dropping, browsing and removing.',
        readOnly:
          'Turns off dropping, browsing and removing, as `disabled` does, for a review step.',
        accept:
          'The types taken: an extension (`pdf` or `.pdf`), a kind (`image`, `audio`, `video`, `text` or `font`) or a MIME type (`image/png`); none takes anything. The zone names them as `PDF or image`.',
        maxSize:
          "The most bytes one file may hold (1 MB is 1,048,576); a bigger one isn't taken. The zone prints it as `up to 10 MB each`.",
        variant: 'A drop zone, or one small button.',
      },
    },
  },
);

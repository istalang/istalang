/**
 * Attaching a file (kit: FileUpload), dropped on its zone or browsed for: one (`fileUpload`, none
 * until attached) or several (`multiFileUpload`, files/multi-file-upload), two components since
 * what each binds differs. A file picked is uploaded by the page's file store at once
 * (inputs/files/file-upload/files.ts), and the field binds what the store gives for it, never the
 * file. Files of another type than `accept` (extensions or kinds: `pdf`, `image`) or over `maxSize`
 * (`10 MB`) are not taken.
 */

import { z } from 'zod';
import { enumOf } from '../../../kit/ista-types.ts';
import { defineComponent } from '../../../kit/schema.ts';
import { field } from '../../field/field.schema.ts';

export const uploadVariant = enumOf('UploadVariant', ['Dropzone', 'Button']);

/** What an upload takes besides its field props. */
export const uploadProps = {
  accept: z.array(z.string()).default([]),
  maxSize: z.string().nullable(),
  variant: uploadVariant.default({ _type: 'Dropzone' }),
};

export const fileUpload = defineComponent('FileUpload', {
  ...field(z.string().nullable()),
  ...uploadProps,
});

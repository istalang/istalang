/**
 * Attaching a file (kit: FileUpload), dropped on its zone or browsed for: one (`fileUpload`, none
 * until attached) or several (`multiFileUpload`, files/multi-file-upload), two components since
 * what each binds differs. A file picked is uploaded by the page's file store at once
 * (inputs/files/files.ts), and the field binds what the store gives for it, never the
 * file. Files of another type than `accept` (extensions or kinds: `pdf`, `image`) or over `maxSize`
 * (`10 MB`) are not taken.
 */

import { z } from 'zod';
import { defineComponent } from '../../../kit/schema.ts';
import { field } from '../../field/field.schema.ts';
import { uploadProps } from '../upload-props.ts';

export const fileUpload = defineComponent('FileUpload', {
  ...field(z.string().nullable()),
  ...uploadProps,
});

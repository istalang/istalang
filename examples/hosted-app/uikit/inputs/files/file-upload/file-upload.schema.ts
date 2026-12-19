/**
 * Attaching a file (kit: FileUpload), dropped on its zone or browsed for: one, none until attached
 * (`multiFileUpload` attaches several; two components since what each binds differs). A file picked
 * is uploaded by the page's file store at once (../files.ts) and the field binds what the store gives
 * for it, never the file; one of another type than `accept` or over `maxSize` isn't taken.
 */

import { z } from 'zod';
import { defineComponent } from '../../../kit/schema.ts';
import { field } from '../../field/field.schema.ts';
import { uploadProps } from '../upload-props.ts';

export const fileUpload = defineComponent('FileUpload', {
  ...field(z.string().nullable()),
  ...uploadProps,
});

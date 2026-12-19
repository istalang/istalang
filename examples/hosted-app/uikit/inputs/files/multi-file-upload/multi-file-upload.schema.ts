/** Several files attached, each its own row (kit: FileUpload `multiple`). */

import { z } from 'zod';
import { defineComponent } from '../../../kit/schema.ts';
import { field } from '../../field/field.schema.ts';
import { uploadProps } from '../file-upload/file-upload.schema.ts';

export const multiFileUpload = defineComponent('MultiFileUpload', {
  ...field(z.array(z.string())),
  ...uploadProps,
});

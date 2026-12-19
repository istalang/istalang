/**
 * What both file uploads take besides their field props (file-upload/, multi-file-upload/), drawn
 * by one uploader (uploader.tsx).
 */

import { z } from 'zod';
import { enumOf } from '../../kit/ista-types.ts';

export const uploadVariant = enumOf('UploadVariant', ['Dropzone', 'Button']);

/** What an upload takes besides its field props. */
export const uploadProps = {
  accept: z.array(z.string()).default([]),
  maxSize: z.string().nullable(),
  variant: uploadVariant.default({ _type: 'Dropzone' }),
};

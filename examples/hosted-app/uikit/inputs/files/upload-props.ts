/**
 * What both file uploads take besides their field props (file-upload/, multi-file-upload/), drawn
 * by one uploader (uploader.tsx).
 */

import { z } from 'zod';
import { enumOf, int } from '../../kit/ista-types.ts';

export const uploadVariant = enumOf('UploadVariant', ['Dropzone', 'Button']);

/**
 * What an upload takes besides its field props: the types it takes (`accept`: an extension, `pdf`;
 * a kind, `image`; or a MIME type, `image/png`), the most bytes a file may hold (`maxSize`).
 */
export const uploadProps = {
  accept: z.array(z.string()).default([]),
  maxSize: int().nullable(),
  variant: uploadVariant.default({ _type: 'Dropzone' }),
};

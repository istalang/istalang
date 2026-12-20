/**
 * What both file uploads take besides their field props (file-upload/, multi-file-upload/), drawn
 * by one uploader (uploader.tsx).
 */

import { z } from 'zod';
import { enumOf, int } from '../../kit/ista-types.ts';

export const uploadVariant = enumOf('UploadVariant', ['Dropzone', 'Button'], {
  about: "How an upload's control looks.",
  members: {
    Dropzone:
      'A dashed zone to drop files on, with a browse link and the types and size it takes printed under it.',
    Button:
      'One small `Attach file` button, `No file yet` beside it while empty: for tight spots such as table cells. It prints no limits and takes no drop.',
  },
});

/** What an upload takes besides its field props. */
export const uploadProps = {
  accept: z.array(z.string()).default([]),
  maxSize: int().nullable(),
  variant: uploadVariant.default({ _type: 'Dropzone' }),
};

/** The help of the props both uploads describe alike, for an upload's doc to spread. */
export const uploadDoc = {
  disabled: 'Turns off dropping, browsing and removing.',
  readOnly: 'Turns off dropping, browsing and removing, as `disabled` does, for a review step.',
  accept:
    'The types taken: an extension (`pdf` or `.pdf`), a kind (`image`, `audio`, `video`, `text` or `font`) or a MIME type (`image/png`); none takes anything. The zone names them as `PDF or image`.',
  variant: 'A drop zone, or one small button.',
} satisfies Partial<Record<keyof typeof uploadProps | 'disabled' | 'readOnly', string>>;

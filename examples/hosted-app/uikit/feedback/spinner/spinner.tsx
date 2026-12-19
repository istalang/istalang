/** A spinner's view: a turning ring in its size, its label beside it (read by screen readers either way). */

import { LoaderCircle } from 'lucide-react';
import type { z } from 'zod';
import { uiOf } from '../../kit/ui.ts';
import type { size } from '../../values/size/size.schema.ts';
import { spinner } from './spinner.schema.ts';

/** The ring's size: 14, 20, 28 (the kit's sm and md, and one step up). */
const rings: Readonly<Record<z.output<typeof size>['_type'], string>> = {
  Sm: 'size-3.5',
  Md: 'size-5',
  Lg: 'size-7',
};

/** What a spinner with no label of its own says to a screen reader. */
const LOADING = 'Loading';

export const spinnerUi = uiOf(spinner, {
  view: ({ label, size: sized }) => (
    <span className="inline-flex items-center gap-2 text-ink-2 text-sm" role="status">
      <LoaderCircle
        aria-hidden="true"
        className={`${rings[sized._type]} animate-spin motion-reduce:animate-none`}
      />
      {label === null ? <span className="sr-only">{LOADING}</span> : <span>{label}</span>}
    </span>
  ),
  text: ({ label }) => label ?? '…',
});

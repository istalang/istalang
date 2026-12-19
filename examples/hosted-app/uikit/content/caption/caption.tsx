/** A caption's view: small mono capitals in the secondary ink, as chysta's eyebrows are drawn. */

import { uiOf } from '../../kit/ui.ts';
import { caption } from './caption.schema.ts';

export const captionUi = uiOf(caption, {
  view: ({ text }) => (
    <p className="font-medium font-mono text-ink-2 text-xs uppercase tracking-widest">{text}</p>
  ),
  text: ({ text }) => text,
});

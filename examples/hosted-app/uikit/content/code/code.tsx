/**
 * Code's view: inline on a muted fill, sitting in its line (never stretched by a column it is a
 * child of), or a block on the ink with its lines kept and a sideways scroll, in the mono face.
 */

import { uiOf } from '../../kit/ui.ts';
import { code } from './code.schema.ts';

export const codeUi = uiOf(code, {
  view: ({ text, block }) =>
    block ? (
      <pre className="overflow-x-auto rounded-(--radius) bg-ink-1 px-4 py-3.5 font-mono text-canvas text-control leading-[1.65]">
        <code>{text}</code>
      </pre>
    ) : (
      <code className="w-fit rounded-sm bg-surface-container px-1.5 py-px font-mono text-control text-ink-1">
        {text}
      </code>
    ),
  text: ({ text }) => `\`${text}\``,
});

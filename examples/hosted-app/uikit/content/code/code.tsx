/**
 * Code's view: inline on a muted fill, or a block on the ink with its lines kept and a sideways
 * scroll, in the mono face.
 */

import { uiOf } from '../../kit/ui.ts';
import { code } from './code.schema.ts';

export const codeUi = uiOf(code, {
  view: ({ text, block }) =>
    block ? (
      <pre className="overflow-x-auto rounded-(--radius) bg-ink-1 px-4 py-3.5 font-mono text-canvas text-sm leading-relaxed">
        <code>{text}</code>
      </pre>
    ) : (
      <code className="rounded-sm bg-surface-container-low px-1.5 py-px font-mono text-ink-1 text-sm">
        {text}
      </code>
    ),
  text: ({ text }) => `\`${text}\``,
});

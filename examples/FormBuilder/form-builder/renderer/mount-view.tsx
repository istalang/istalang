/**
 * A dynamic mount: another form, which its host runs and whose data it sends back as a `Set` on the
 * mount's key (spec §6.3). This renderer doesn't run the mounted form. It says so, and takes the
 * form's data as JSON text instead, so a form holding a mount can still be filled and submitted.
 *
 * - The text is sent once it parses as JSON; until then it stays a draft, and the mount keeps the
 *   data it had.
 */

import { Puzzle } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { ErrorList } from './error-list.tsx';
import { cx, fieldLabel, textBox } from './styles.ts';
import { texts } from './texts.ts';
import type { FormNode, Send } from './tree.ts';

type MountNode = Extract<FormNode, { readonly _type: 'Mount' }>;

export function MountView({
  node,
  send,
}: {
  readonly node: MountNode;
  readonly send: Send;
}): ReactNode {
  const [draft, setDraft] = useState('');
  return (
    <div className="grid gap-4 rounded-fb border border-dashed border-fb-line bg-fb-sunken/60 p-5">
      <p className="flex items-start gap-3 text-sm text-fb-muted">
        <Puzzle aria-hidden={true} className="mt-0.5 size-4 shrink-0 text-fb-accent-text" />
        {texts.unsupportedMount(node.label)}
      </p>
      <label className="grid gap-1.5">
        <span className={fieldLabel}>{texts.mountData}</span>
        <textarea
          className={cx(textBox, 'min-h-24 resize-y font-mono text-xs')}
          value={draft}
          aria-invalid={node.errors.length > 0}
          spellCheck={false}
          onChange={(event) => {
            const text = event.target.value;
            setDraft(text);
            if (parses(text)) {
              send({ _type: 'Set', key: node.key, value: text });
            }
          }}
        />
      </label>
      <ErrorList errors={node.errors} />
    </div>
  );
}

/** Whether `text` is JSON. */
function parses(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

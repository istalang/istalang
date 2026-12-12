/**
 * A dynamic mount: another form, which its host runs and whose data it sends back as a `Set` on the
 * mount's key (spec §6.3). This renderer doesn't run the mounted form. It says so, and takes the
 * form's data as JSON text instead, so a form holding a mount can still be filled and submitted.
 *
 * - The text is sent once it parses as JSON; until then it stays a draft, and the mount keeps the
 *   data it had.
 */

import { type ReactNode, useState } from 'react';
import { ErrorList } from './error-list.tsx';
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
    <div className="fb-mount">
      <p>{texts.unsupportedMount(node.label)}</p>
      <label className="fb-field">
        <span className="fb-label">{texts.mountData}</span>
        <textarea
          value={draft}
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

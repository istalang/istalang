/**
 * What a typed input shows while a person types into it (a text field, a date's segments): it
 * echoes what is typed at once, and shows the drawn value once every edit typed is settled, never
 * an older keystroke's, so what is typed never goes back mid-typing. What typed is no value yet (a
 * number's `1.5`, a date's half-typed year) is handed on as nothing and shows until the input is
 * left.
 */

import { useState } from 'react';

/** What was last typed into an input, and whether it was handed on as an edit. */
interface Typed {
  readonly value: string;
  readonly handed: boolean;
}

/**
 * What an input shows, and what typing into it does (`hand` it on, if it is a value): what was typed
 * while an edit it handed on is unsettled or what was typed was no value (until the field is left);
 * otherwise the drawn value. Which value shows follows the edits' settling, never what the values
 * look like, so a drawing answering an older keystroke never shows mid-typing and a view that
 * normalizes what it draws shows its own value once the typing has settled.
 */
export function useEcho(
  drawn: string,
  hand: (typed: string) => Promise<unknown> | undefined,
): { readonly shown: string; readonly type: (typed: string) => void; readonly leave: () => void } {
  const [typed, setTyped] = useState<Typed | undefined>(undefined);
  const [unsettled, setUnsettled] = useState(0);
  const held = typed !== undefined && (unsettled > 0 || !typed.handed);
  const type = (value: string) => {
    const edit = hand(value);
    setTyped({ value, handed: edit !== undefined });
    if (edit !== undefined) {
      setUnsettled((n) => n + 1);
      edit.finally(() => setUnsettled((n) => n - 1)).catch(() => undefined);
    }
  };
  const leave = () => {
    if (unsettled === 0) {
      setTyped(undefined);
    }
  };
  return { shown: held ? typed.value : drawn, type, leave };
}

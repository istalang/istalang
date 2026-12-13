/**
 * A JSON value, drawn as `JSON.stringify` lays it out, its tokens colored by kind (a key, a string,
 * a number or Boolean, `null`): what a submit gave, for the reader to check. The layout is
 * stringify's; only the coloring is this module's, one pass of a token pattern over its text.
 */

import type { ReactNode } from 'react';

const indent = 2;

/** A string (a key when a colon follows it), a number, a Boolean or `null`. */
const token =
  /(?<string>"(?:\\.|[^"\\])*")(?<colon>\s*:)?|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\btrue\b|\bfalse\b|\bnull\b/gu;

const looks = {
  key: 'text-fb-accent-text',
  string: 'text-fb-success',
  literal: 'font-semibold',
  null: 'text-fb-muted',
} as const;

export function JsonView({ value }: { readonly value: unknown }): ReactNode {
  const text = JSON.stringify(value, null, indent);
  const parts: ReactNode[] = [];
  let at = 0;
  for (const match of text.matchAll(token)) {
    parts.push(text.slice(at, match.index));
    const [whole] = match;
    const { string, colon } = match.groups ?? {};
    parts.push(
      <span key={match.index} className={looks[kindOf(whole, string, colon)]}>
        {string ?? whole}
      </span>,
      colon ?? '',
    );
    at = match.index + whole.length;
  }
  parts.push(text.slice(at));
  return (
    <pre className="overflow-x-auto rounded-fb border border-fb-line bg-fb-sunken p-4 font-mono text-xs leading-relaxed text-fb-ink">
      <code>{parts}</code>
    </pre>
  );
}

function kindOf(
  whole: string,
  string: string | undefined,
  colon: string | undefined,
): keyof typeof looks {
  if (string !== undefined) {
    return colon === undefined ? 'string' : 'key';
  }
  return whole === 'null' ? 'null' : 'literal';
}

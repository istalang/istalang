/**
 * A JSON value, drawn as indented, colored source: what a submit gave, for the reader to check.
 * It draws the parsed value, never the text, so its layout is its own and every value is colored
 * by its kind.
 */

import type { ReactNode } from 'react';

const indent = '  ';
/** The text between tokens, as JSON writes it. */
const punctuation = { newline: '\n', colon: ': ', comma: ',', null: 'null' } as const;

export function JsonView({ value }: { readonly value: unknown }): ReactNode {
  return (
    <pre className="overflow-x-auto rounded-fb border border-fb-line bg-fb-sunken p-4 font-mono text-xs leading-relaxed text-fb-ink">
      <code>
        <Json value={value} depth={0} />
      </code>
    </pre>
  );
}

function Json({ value, depth }: { readonly value: unknown; readonly depth: number }): ReactNode {
  if (value === null) {
    return <span className="text-fb-muted">{punctuation.null}</span>;
  }
  if (Array.isArray(value)) {
    return (
      <Nested open="[" close="]" depth={depth}>
        {value.map((each, index) => ({ key: String(index), label: null, value: each }))}
      </Nested>
    );
  }
  switch (typeof value) {
    case 'object':
      return (
        <Nested open="{" close="}" depth={depth}>
          {Object.entries(value).map(([key, each]) => ({ key, label: key, value: each }))}
        </Nested>
      );
    case 'string':
      return (
        <span className="text-emerald-600 dark:text-emerald-400">{JSON.stringify(value)}</span>
      );
    case 'number':
      return <span className="text-amber-600 dark:text-amber-400">{String(value)}</span>;
    case 'boolean':
      return <span className="text-sky-600 dark:text-sky-400">{String(value)}</span>;
    default:
      return <span>{String(value)}</span>;
  }
}

interface Entry {
  readonly key: string;
  readonly label: string | null;
  readonly value: unknown;
}

/** An array's or object's entries, one per line, indented a level deeper than its brackets. */
function Nested({
  open,
  close,
  depth,
  children: entries,
}: {
  readonly open: string;
  readonly close: string;
  readonly depth: number;
  readonly children: readonly Entry[];
}): ReactNode {
  if (entries.length === 0) {
    return `${open}${close}`;
  }
  const inner = indent.repeat(depth + 1);
  return (
    <>
      {open}
      {entries.map((entry, index) => (
        <span key={entry.key}>
          {punctuation.newline}
          {inner}
          {entry.label === null ? null : (
            <>
              <span className="text-fb-accent">{JSON.stringify(entry.label)}</span>
              {punctuation.colon}
            </>
          )}
          <Json value={entry.value} depth={depth + 1} />
          {index < entries.length - 1 ? punctuation.comma : null}
        </span>
      ))}
      {punctuation.newline}
      {indent.repeat(depth)}
      {close}
    </>
  );
}

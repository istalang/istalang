/**
 * A field node, drawn by its widget: plain HTML controls sending `Set` (and `Search`) by the
 * node's key. A field holds no state of its own beyond what an input is typing; its value is the
 * tree's.
 *
 * - Labels (spec §4.6): a checkbox or toggle draws its own; a `choice` or `raw` is drawn by its
 *   repeat or control layout, which names it, so it draws none and is named for assistive tech
 *   only; every other field draws its label above or beside it, as its layout's label style says
 *   (CSS).
 * - A typed text is held as a draft while its input has focus, so a half-typed number (`1.`) stays
 *   on screen while the field keeps its last value; on blur the input shows the field's value again.
 * - An upload has no upload service here: it sets the file's name as its id.
 */

import { type ReactNode, useState } from 'react';
import { type ByType, byType } from './dispatch.ts';
import { ErrorList } from './error-list.tsx';
import { texts } from './texts.ts';
import type { FieldNode, FieldWidget, Send } from './tree.ts';
import { inputTypeOf, jsonOf, textOf } from './value-text.ts';

interface ControlProps {
  readonly node: FieldNode;
  readonly send: Send;
}

/** The widgets that draw their own label, or are named by their parent. */
const unlabeled = new Set<FieldWidget['_type']>(['Checkbox', 'Toggle', 'Choice', 'Raw']);

export function FieldView({ node, send }: ControlProps): ReactNode {
  return (
    <div className="fb-field" data-key={node.key}>
      {unlabeled.has(node.widget._type) ? null : (
        <label className="fb-label" htmlFor={node.key}>
          {node.label}
        </label>
      )}
      <div className="fb-control">
        {byType(controls, node.widget, { node, send })}
        {node.help === null ? null : <small className="fb-help">{node.help}</small>}
        <ErrorList errors={node.errors} />
      </div>
    </div>
  );
}

const controls = {
  Input: ({ placeholder }, props) => <TextControl {...props} placeholder={placeholder} />,
  Textarea: ({ rows }, props) => (
    <TextControl {...props} multiline={{ rows: rows === null ? undefined : Number(rows) }} />
  ),
  Datepicker: (_, props) => <TextControl {...props} />,
  Raw: (_, props) => <TextControl {...props} />,
  Select: ({ placeholder }, props) => <SelectControl {...props} placeholder={placeholder} />,
  Choice: (_, props) => <SelectControl {...props} placeholder={null} />,
  Autocomplete: ({ placeholder }, props) => (
    <AutocompleteControl {...props} placeholder={placeholder} />
  ),
  Radio: ({ orientation }, { node, send }) => (
    <div
      className={`fb-options fb-${orientation?._type === 'Vertical' ? 'vertical' : 'horizontal'}`}
      role="radiogroup"
      aria-label={node.label}
    >
      {node.options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={node.key}
            checked={option.value === node.value}
            disabled={node.readOnly}
            onChange={() => send({ _type: 'Set', key: node.key, value: option.value })}
          />
          {option.label}
        </label>
      ))}
    </div>
  ),
  Segmented: (_, { node, send }) => (
    <fieldset className="fb-segmented" aria-label={node.label}>
      {node.options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === node.value}
          disabled={node.readOnly}
          onClick={() => send({ _type: 'Set', key: node.key, value: option.value })}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  ),
  Checkbox: (_, props) => <CheckControl {...props} asSwitch={false} />,
  Toggle: (_, props) => <CheckControl {...props} asSwitch={true} />,
  Upload: (_, { node, send }) => (
    <span className="fb-upload">
      <input
        id={node.key}
        type="file"
        disabled={node.readOnly}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file !== undefined) {
            send({ _type: 'Set', key: node.key, value: JSON.stringify(file.name) });
          }
        }}
      />
      {node.value === null ? null : <span>{textOf(node.kind, node.value)}</span>}
    </span>
  ),
} satisfies ByType<FieldWidget, ControlProps>;

/** An input or textarea editing the field's value as text, by its value kind. */
function TextControl({
  node,
  send,
  placeholder,
  multiline,
}: ControlProps & {
  readonly placeholder?: string | null;
  readonly multiline?: { readonly rows: number | undefined };
}): ReactNode {
  const [draft, setDraft] = useState<string | null>(null);
  const common = {
    id: node.key,
    value: draft ?? textOf(node.kind, node.value),
    placeholder: placeholder ?? undefined,
    readOnly: node.readOnly,
    'aria-label': node.label,
    onBlur: () => setDraft(null),
    onChange: (event: { readonly target: { readonly value: string } }) => {
      const text = event.target.value;
      setDraft(text);
      const value = jsonOf(node.kind, text);
      if (value !== undefined) {
        send({ _type: 'Set', key: node.key, value });
      }
    },
  };
  return multiline === undefined ? (
    <input
      {...common}
      type={inputTypeOf(node.kind)}
      step={node.kind._type === 'Number' ? 'any' : undefined}
    />
  ) : (
    <textarea {...common} rows={multiline.rows} />
  );
}

/** A select of the field's options; `''` while unanswered. */
function SelectControl({
  node,
  send,
  placeholder,
}: ControlProps & { readonly placeholder: string | null }): ReactNode {
  return (
    <select
      id={node.key}
      aria-label={node.label}
      value={node.value ?? ''}
      disabled={node.readOnly}
      onChange={(event) => send({ _type: 'Set', key: node.key, value: event.target.value })}
    >
      <option value="" disabled={true}>
        {placeholder ?? texts.unanswered}
      </option>
      {node.options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

/** A search box whose text the field's options read (`Search`), listing them to pick. */
function AutocompleteControl({
  node,
  send,
  placeholder,
}: ControlProps & { readonly placeholder: string | null }): ReactNode {
  const [typed, setTyped] = useState('');
  const picked = node.options.find((option) => option.value === node.value);
  return (
    <div className="fb-autocomplete">
      <input
        id={node.key}
        type="search"
        value={typed}
        placeholder={placeholder ?? undefined}
        readOnly={node.readOnly}
        aria-label={node.label}
        onChange={(event) => {
          setTyped(event.target.value);
          send({ _type: 'Search', key: node.key, text: event.target.value });
        }}
      />
      {node.value === null ? null : (
        <span className="fb-picked">{picked?.label ?? textOf(node.kind, node.value)}</span>
      )}
      <ul>
        {node.options.map((option) => (
          <li key={option.value}>
            <button
              type="button"
              aria-pressed={option.value === node.value}
              disabled={node.readOnly}
              onClick={() => send({ _type: 'Set', key: node.key, value: option.value })}
            >
              {option.label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A checkbox, or a switch, drawing its own label. */
function CheckControl({
  node,
  send,
  asSwitch,
}: ControlProps & { readonly asSwitch: boolean }): ReactNode {
  const input = {
    id: node.key,
    type: 'checkbox',
    checked: textOf(node.kind, node.value) === 'true',
    disabled: node.readOnly,
    onChange: (event: { readonly target: { readonly checked: boolean } }) => {
      const value = jsonOf(node.kind, String(event.target.checked));
      if (value !== undefined) {
        send({ _type: 'Set', key: node.key, value });
      }
    },
  };
  return asSwitch ? (
    <label className="fb-check">
      <input {...input} role="switch" aria-checked={input.checked} />
      {node.label}
    </label>
  ) : (
    <label className="fb-check">
      <input {...input} />
      {node.label}
    </label>
  );
}

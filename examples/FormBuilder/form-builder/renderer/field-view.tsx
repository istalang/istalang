/**
 * A field node, drawn by its widget: HTML controls sending `Set` (and `Search`) by the node's key,
 * styled as the renderer's theme. A field holds no state of its own beyond what an input is typing;
 * its value is the tree's.
 *
 * - Labels (spec §4.6): a checkbox or toggle draws its own; a `choice` or `raw` is drawn by its
 *   repeat or control layout, which names it, so it draws none and is named for assistive tech
 *   only; every other field draws its label above or beside it, or for assistive tech only, as
 *   the layout holding it says (`labels`, given by that layout).
 * - A typed text is held as a draft while its input has focus, so a half-typed number (`1.`) stays
 *   on screen while the field keeps its last value; on blur the input shows the field's value again.
 * - A control showing errors is `aria-invalid`, which its look reads (styles.ts).
 * - Radios and segments stay native radios and buttons, drawn as chips and a sliding pill, so the
 *   keyboard and assistive tech get them as they are.
 * - An upload has no upload service here: it sets the file's name as its id.
 */

import { ChevronDown, Hash, type LucideIcon, Search, Upload } from 'lucide-react';
import { motion } from 'motion/react';
import { type ReactNode, useState } from 'react';
import { type ByType, byType } from './dispatch.ts';
import { ErrorList } from './error-list.tsx';
import { RadioChips } from './radio-chips.tsx';
import {
  chip,
  cx,
  fieldLabel,
  focusRing,
  focusRingPeer,
  focusRingWithin,
  hint,
  textBox,
  textBoxIcon,
  textBoxWithIcon,
} from './styles.ts';
import { texts } from './texts.ts';
import type { FieldNode, FieldWidget, LabelStyle, Send, ValueKind } from './tree.ts';
import { inputTypeOf, jsonOf, textOf } from './value-text.ts';

interface ControlProps {
  readonly node: FieldNode;
  readonly send: Send;
}

/** The widgets that draw their own label, or are named by their parent. */
const unlabeled = new Set<FieldWidget['_type']>(['Checkbox', 'Toggle', 'Choice', 'Raw']);

/** A checkbox's or switch's own label, beside it. */
const checkLabel =
  'flex cursor-pointer items-center gap-3 text-sm text-fb-ink has-disabled:cursor-not-allowed has-disabled:opacity-60';

/** Where a label sits, by the label style of the layout holding its field. */
const labelPlacements = {
  Top: { field: 'grid gap-1.5', label: fieldLabel },
  Start: {
    field: 'grid gap-1.5 sm:grid-cols-[11rem_1fr] sm:gap-x-6',
    label: `${fieldLabel} sm:pt-2.5`,
  },
  Hidden: { field: 'grid', label: 'sr-only' },
} as const satisfies Record<
  LabelStyle['_type'],
  { readonly field: string; readonly label: string }
>;

export function FieldView({
  node,
  send,
  labels,
}: ControlProps & { readonly labels: LabelStyle['_type'] }): ReactNode {
  const placement = labelPlacements[labels];
  return (
    <div className={placement.field} data-key={node.key}>
      {unlabeled.has(node.widget._type) ? null : (
        <label className={placement.label} htmlFor={node.key}>
          {node.label}
        </label>
      )}
      <div className="grid min-w-0 gap-1.5">
        {byType(controls, node.widget, { node, send })}
        {node.help === null ? null : <small className={hint}>{node.help}</small>}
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
    <RadioChips
      name={node.key}
      label={node.label}
      choices={node.options}
      picked={node.value}
      pick={(option) => send({ _type: 'Set', key: node.key, value: option.value })}
      vertical={orientation?._type === 'Vertical'}
      invalid={invalid(node)}
      disabled={node.readOnly}
    />
  ),
  Segmented: (_, props) => <SegmentedControl {...props} />,
  Checkbox: (_, { node, send }) => (
    <label className={checkLabel}>
      <input
        {...checkProps(node, send)}
        className="size-4 rounded accent-fb-accent"
        aria-invalid={invalid(node)}
      />
      {node.label}
    </label>
  ),
  Toggle: (_, { node, send }) => (
    <label className={checkLabel}>
      <input
        {...checkProps(node, send)}
        className="peer sr-only"
        role="switch"
        aria-checked={checked(node)}
        aria-invalid={invalid(node)}
      />
      <span
        aria-hidden={true}
        className={cx(
          'relative h-6 w-11 shrink-0 rounded-full bg-fb-line transition-colors duration-200 peer-checked:bg-fb-accent peer-checked:[&>span]:translate-x-5',
          focusRingPeer,
        )}
      >
        <span className="absolute start-0.5 top-0.5 size-5 rounded-full bg-fb-knob shadow-sm transition-transform duration-200" />
      </span>
      {node.label}
    </label>
  ),
  Upload: ({ dropzone }, { node, send }) => (
    <label
      className={cx(
        'flex cursor-pointer items-center gap-3 rounded-fb border border-dashed border-fb-line bg-fb-sunken/60 text-sm text-fb-muted transition-colors duration-150',
        'hover:border-fb-accent hover:bg-fb-accent/5 hover:text-fb-accent-text',
        focusRingWithin,
        'aria-invalid:border-fb-danger',
        dropzone === true ? 'flex-col justify-center px-6 py-8 text-center' : 'px-4 py-3',
      )}
      aria-invalid={invalid(node)}
    >
      <Upload aria-hidden={true} className={dropzone === true ? 'size-6' : 'size-4'} />
      <span>
        {node.value === null ? (
          texts.chooseFile
        ) : (
          <span className="font-medium text-fb-ink">{textOf(node.kind, node.value)}</span>
        )}
      </span>
      <input
        id={node.key}
        type="file"
        className="sr-only"
        disabled={node.readOnly}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file !== undefined) {
            send({ _type: 'Set', key: node.key, value: JSON.stringify(file.name) });
          }
        }}
      />
    </label>
  ),
} satisfies ByType<FieldWidget, ControlProps>;

/** Whether `node` shows errors, as its control's `aria-invalid`. */
function invalid(node: FieldNode): boolean {
  return node.errors.length > 0;
}

/** The icon a text box of `kind` leads with, if any. */
const kindIcons = {
  Text: null,
  Number: Hash,
  Integer: Hash,
  Boolean: null,
  Date: null,
  Datetime: null,
  File: null,
} as const satisfies Record<ValueKind['_type'], LucideIcon | null>;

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
  const Icon = multiline === undefined ? kindIcons[node.kind._type] : null;
  const common = {
    id: node.key,
    value: draft ?? textOf(node.kind, node.value),
    placeholder: placeholder ?? undefined,
    readOnly: node.readOnly,
    'aria-label': node.label,
    'aria-invalid': invalid(node),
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
  if (multiline !== undefined) {
    return <textarea {...common} className={cx(textBox, 'resize-y')} rows={multiline.rows} />;
  }
  return (
    <div className="relative">
      {Icon === null ? null : <Icon aria-hidden={true} className={textBoxIcon} />}
      <input
        {...common}
        className={Icon === null ? textBox : textBoxWithIcon}
        type={inputTypeOf(node.kind)}
        step={node.kind._type === 'Number' ? 'any' : undefined}
      />
    </div>
  );
}

/** A select of the field's options; `''` while unanswered. */
function SelectControl({
  node,
  send,
  placeholder,
}: ControlProps & { readonly placeholder: string | null }): ReactNode {
  return (
    <div className="relative">
      <select
        id={node.key}
        className={cx(textBox, 'cursor-pointer appearance-none pe-10')}
        aria-label={node.label}
        aria-invalid={invalid(node)}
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
      <ChevronDown
        aria-hidden={true}
        className="pointer-events-none absolute end-3.5 top-1/2 size-4 -translate-y-1/2 text-fb-muted"
      />
    </div>
  );
}

/** Buttons of the field's options, the picked one under a pill that slides to it. */
function SegmentedControl({ node, send }: ControlProps): ReactNode {
  return (
    <fieldset
      className="inline-flex w-fit flex-wrap gap-1 rounded-fb border border-fb-line bg-fb-sunken p-1"
      aria-label={node.label}
      aria-invalid={invalid(node)}
    >
      {node.options.map((option) => {
        const pressed = option.value === node.value;
        return (
          <button
            key={option.value}
            type="button"
            className={cx(
              'relative rounded-fb-inner px-3.5 py-1.5 text-sm font-medium text-fb-muted transition-colors duration-150 hover:text-fb-ink aria-pressed:text-fb-ink disabled:opacity-60',
              focusRing,
            )}
            aria-pressed={pressed}
            disabled={node.readOnly}
            onClick={() => send({ _type: 'Set', key: node.key, value: option.value })}
          >
            {pressed ? (
              <motion.span
                layoutId={`${node.key}/picked`}
                className="absolute inset-0 rounded-[inherit] bg-fb-surface shadow-sm ring-1 ring-fb-line"
              />
            ) : null}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </fieldset>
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
    <div className="grid gap-2.5">
      <div className="relative">
        <Search aria-hidden={true} className={textBoxIcon} />
        <input
          id={node.key}
          type="search"
          className={textBoxWithIcon}
          value={typed}
          placeholder={placeholder ?? undefined}
          readOnly={node.readOnly}
          aria-label={node.label}
          aria-invalid={invalid(node)}
          onChange={(event) => {
            setTyped(event.target.value);
            send({ _type: 'Search', key: node.key, text: event.target.value });
          }}
        />
      </div>
      {node.value === null ? null : (
        <span className="text-xs text-fb-muted">
          {texts.picked}{' '}
          <span className="font-medium text-fb-ink">
            {picked?.label ?? textOf(node.kind, node.value)}
          </span>
        </span>
      )}
      <ul className="flex flex-wrap gap-2">
        {node.options.map((option) => (
          <li key={option.value}>
            <button
              type="button"
              className={chip}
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

/** Whether a Boolean field is checked. */
function checked(node: FieldNode): boolean {
  return textOf(node.kind, node.value) === 'true';
}

/** A checkbox input's props, for a checkbox or a switch: the field's Boolean, sent on change. */
function checkProps(node: FieldNode, send: Send) {
  return {
    id: node.key,
    type: 'checkbox',
    checked: checked(node),
    disabled: node.readOnly,
    onChange: (event: { readonly target: { readonly checked: boolean } }) => {
      const value = jsonOf(node.kind, String(event.target.checked));
      if (value !== undefined) {
        send({ _type: 'Set', key: node.key, value });
      }
    },
  } as const;
}

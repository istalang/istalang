/**
 * The kit's nodes as React elements: one view per node type, in a table keyed by it
 * (bridge/variants.ts), so a node type with no view fails to compile. A drawing is flat, its nodes
 * by path; the tree is its paths' (nodes.ts `childPaths`).
 *
 * - **What a person does goes to `actions`**: an edit with the input it edits, a press with the
 *   button's path. The renderer decides nothing: what an edit or a press does is the copy's. A
 *   drawing that takes nothing (a closed view's) is given no actions, every control of it disabled.
 * - **Inputs echo what is typed** at once, and take the drawing's value whenever a patch brings a
 *   new one, so the copy stays the authority while an edit's feed is under way. A number field
 *   hands on only whole numbers, and an emptied date field none.
 * - **A person** the app names by id is drawn by the name the platform's profiles give them
 *   (profiles.ts), which the page provides; the app's code never holds the name.
 * - Styling is this example's own (Tailwind; web/app.css scans the example's folder).
 */

import { type ReactNode, useContext, useId, useState } from 'react';
import Markdown from 'react-markdown';
import type { Drawing } from '../../bridge/client/drawing.ts';
import { type ByType, byType } from '../../bridge/variants.ts';
import type { PersonId } from '../../bridge/wire.ts';
import { childPaths, type InputNode, type Node, nodesOf } from './nodes.ts';
import { Profiles } from './profiles.ts';

/** What the person does to a drawing: an edit gives an input a value of its own type. */
export interface DrawingActions {
  readonly edit: <I extends InputNode>(input: I, value: I['value']) => void;
  readonly press: (path: string) => void;
}

/** A child of a node: its path, and it drawn, keyed by its path. */
interface Child {
  readonly path: string;
  readonly element: ReactNode;
}

/** What a node's view is given besides the node. */
interface ViewProps {
  readonly path: string;
  readonly children: readonly Child[];
  readonly actions: DrawingActions | undefined;
}

type ToneName = Extract<Node, { readonly _type: 'Badge' }>['tone']['_type'];

const badgeTones: Readonly<Record<ToneName, string>> = {
  Neutral: 'bg-slate-100 text-slate-700',
  Info: 'bg-sky-100 text-sky-800',
  Success: 'bg-emerald-100 text-emerald-800',
  Warning: 'bg-amber-100 text-amber-800',
  Danger: 'bg-rose-100 text-rose-800',
};

const buttonTones: Readonly<Record<ToneName, string>> = {
  Neutral: 'bg-slate-800 text-white hover:bg-slate-700',
  Info: 'bg-sky-600 text-white hover:bg-sky-500',
  Success: 'bg-emerald-600 text-white hover:bg-emerald-500',
  Warning: 'bg-amber-500 text-slate-900 hover:bg-amber-400',
  Danger: 'bg-rose-600 text-white hover:bg-rose-500',
};

/** The drawn value of an input, and what is typed in it until a patch brings a new one. */
function useEcho(drawn: string): readonly [string, (typed: string) => void] {
  const [echo, setEcho] = useState(drawn);
  const [seen, setSeen] = useState(drawn);
  if (seen !== drawn) {
    setSeen(drawn);
    setEcho(drawn);
  }
  return [echo, setEcho];
}

/** An input's label above it, and its errors below, which describe it. */
function Field({
  input,
  id,
  children,
}: {
  readonly input: InputNode;
  readonly id: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <label className="font-medium text-slate-700" htmlFor={id}>
        {input.label}
      </label>
      {children}
      <span className="text-rose-600 text-xs" id={`${id}-errors`}>
        {input.errors.join(' · ')}
      </span>
    </div>
  );
}

const fieldClass =
  'rounded-md border border-slate-300 px-2 py-1.5 focus:border-sky-500 focus:outline-none';

/** A field typed into as text, `lines` high: what it hands on of the text, if anything. */
function TypedField<I extends InputNode>({
  input,
  drawn,
  read,
  type,
  lines = 1,
  actions,
}: {
  readonly input: I;
  readonly drawn: string;
  readonly read: (typed: string) => { readonly value: I['value'] } | undefined;
  readonly type: 'text' | 'date' | 'number';
  readonly lines?: number;
  readonly actions: DrawingActions | undefined;
}) {
  const [echo, setEcho] = useEcho(drawn);
  const id = useId();
  const described = {
    id,
    'aria-describedby': `${id}-errors`,
    'aria-invalid': input.errors.length > 0,
    disabled: actions === undefined,
  };
  const onTyped = (typed: string) => {
    setEcho(typed);
    const handed = read(typed);
    if (handed !== undefined) {
      actions?.edit(input, handed.value);
    }
  };
  return (
    <Field id={id} input={input}>
      {lines > 1 ? (
        <textarea
          {...described}
          className={fieldClass}
          onChange={(event) => onTyped(event.target.value)}
          rows={lines}
          value={echo}
        />
      ) : (
        <input
          {...described}
          className={fieldClass}
          onChange={(event) => onTyped(event.target.value)}
          type={type}
          value={echo}
        />
      )}
    </Field>
  );
}

function PersonName({ id }: { readonly id: PersonId }) {
  return <span>{useContext(Profiles)(id)}</span>;
}

const wholeNumber = /^-?\d+$/u;

/** Children drawn in order. */
const drawnChildren = (children: readonly Child[]) => children.map(({ element }) => element);

const views: ByType<Node, ReactNode, [ViewProps]> = {
  TextField: (node, { actions }) => (
    <TypedField
      actions={actions}
      drawn={node.value}
      input={node}
      lines={Number(node.lines)}
      read={(typed) => ({ value: typed })}
      type="text"
    />
  ),
  DateField: (node, { actions }) => (
    <TypedField
      actions={actions}
      drawn={node.value ?? ''}
      input={node}
      read={(typed) => ({ value: typed === '' ? null : typed })}
      type="date"
    />
  ),
  NumberField: (node, { actions }) => (
    <TypedField
      actions={actions}
      drawn={String(node.value)}
      input={node}
      read={(typed) => (wholeNumber.test(typed) ? { value: BigInt(typed) } : undefined)}
      type="number"
    />
  ),
  Toggle: (node, { actions }) => (
    <label className="flex items-center gap-2 text-sm">
      <input
        checked={node.value}
        disabled={actions === undefined}
        onChange={(event) => actions?.edit(node, event.target.checked)}
        type="checkbox"
      />
      <span>{node.label}</span>
    </label>
  ),
  Button: (node, { path, actions }) => (
    <button
      className={`rounded-md px-3 py-1.5 font-medium text-sm ${buttonTones[node.tone._type]}`}
      disabled={actions === undefined}
      onClick={() => actions?.press(path)}
      type="button"
    >
      {node.label}
    </button>
  ),
  Badge: (node) => (
    <span className={`rounded-full px-2 py-0.5 font-medium text-xs ${badgeTones[node.tone._type]}`}>
      {node.label}
    </span>
  ),
  PersonName: (node) => <PersonName id={node.id} />,
  Stat: (node) => (
    <div className="flex flex-col">
      <span className="text-slate-500 text-xs uppercase">{node.label}</span>
      <span className="font-semibold text-2xl">{node.value}</span>
    </div>
  ),
  Heading: (node) => <h2 className="font-semibold text-lg">{node.text}</h2>,
  Text: (node) => (
    <div className="text-slate-700 text-sm">
      <Markdown>{node.markdown}</Markdown>
    </div>
  ),
  Card: (node, { children }) => (
    <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="font-semibold text-lg">{node.title}</h2>
      {drawnChildren(children)}
    </section>
  ),
  Section: (node, { children }) => (
    <section className="flex flex-col gap-2">
      {node.title === null ? null : <h3 className="font-medium">{node.title}</h3>}
      {drawnChildren(children)}
    </section>
  ),
  Table: (node, { children }) => (
    <table className="w-full text-left text-sm">
      <thead>
        <tr>
          {node.columns.map((column) => (
            <th className="border-slate-200 border-b py-1 font-medium" key={column}>
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{drawnChildren(children)}</tbody>
    </table>
  ),
  TableRow: (_node, { children }) => (
    <tr>
      {children.map(({ path, element }) => (
        <td className="py-1" key={path}>
          {element}
        </td>
      ))}
    </tr>
  ),
  Row: (_node, { children }) => (
    <div className="flex flex-wrap items-center gap-3">{drawnChildren(children)}</div>
  ),
  Column: (_node, { children }) => (
    <div className="flex flex-col gap-3">{drawnChildren(children)}</div>
  ),
  Fragment: (_node, { children }) => drawnChildren(children),
};

/** What every node of one drawing is drawn with. */
interface Drawn {
  readonly drawing: Drawing;
  readonly children: ReadonlyMap<string, readonly string[]>;
  readonly actions: DrawingActions | undefined;
}

/** The node at `path`, and its children, drawn. */
function NodeView({ drawn, path }: { readonly drawn: Drawn; readonly path: string }) {
  const node = nodesOf(drawn.drawing).get(path);
  if (node === undefined) {
    return null;
  }
  const below = (drawn.children.get(path) ?? []).map((child) => ({
    path: child,
    element: <NodeView drawn={drawn} key={child} path={child} />,
  }));
  return byType(views, node, { path, children: below, actions: drawn.actions });
}

/** `drawing` as React elements, from its root. */
export function DrawingView({
  drawing,
  actions,
}: {
  readonly drawing: Drawing;
  readonly actions: DrawingActions | undefined;
}) {
  return <NodeView drawn={{ drawing, children: childPaths(drawing), actions }} path="" />;
}

/**
 * Any node of a served form's tree, drawn by its kind and widget (spec §6.4): one recursive
 * component that knows nothing of any particular form. Every node is keyed by its node key, so React
 * keeps a node's elements and state (a wizard's step, an input's draft) across trees.
 * - The runtime gives the host an unchanged node as the same frozen object (spec §17.4), so a node
 *   view is memoized on its node: an edit re-renders only the nodes it changed.
 *
 * - A node's `ui.parent` (a section's span, an hstack's grow, a table column's width) styles the
 *   wrapper its parent lays out.
 * - A layout's label style applies to the fields it holds directly (CSS), as spec §4.6 says the
 *   parent layout draws its children's labels.
 * - A repeat's rows each get a remove button, and it gets an add button while `canAdd`. A
 *   multiselect or checkboxes repeat draws its rows' choices as selects: the tree gives choices per
 *   row only, so there is nothing to draw an unchecked box from.
 * - A table draws its rows' `tablerow` cells as columns, headed by the first row's labels.
 * - A dynamic mount (another form, run by the host) is not supported: it draws a placeholder.
 */

import { type CSSProperties, memo, type ReactNode, useState } from 'react';
import { type ByType, byType } from './dispatch.ts';
import { ErrorList } from './error-list.tsx';
import { FieldView } from './field-view.tsx';
import { texts } from './texts.ts';
import {
  type FormNode,
  type LabelStyle,
  type LayoutNode,
  type LayoutWidget,
  type ParentUi,
  type RepeatNode,
  type RepeatWidget,
  type Row,
  type Send,
  showsErrors,
  type VariantNode,
  type VariantWidget,
} from './tree.ts';

interface Props<N> {
  readonly node: N;
  readonly send: Send;
}

/** `node` and what it shows, inside the wrapper its parent lays out. */
export const NodeView = memo(nodeView);

function nodeView({ node, send }: Props<FormNode>): ReactNode {
  return (
    <div className="fb-node" style={node.parent === null ? undefined : placed(node.parent)}>
      {byType(kinds, node, send)}
    </div>
  );
}

const kinds = {
  Field: (node, send) => <FieldView node={node} send={send} />,
  Layout: (node, send) => byType(layouts, node.widget, { node, send }),
  Repeat: (node, send) => (
    <fieldset className="fb-repeat">
      <Legend label={node.label} />
      {byType(repeats, node.widget, { node, send })}
      <ErrorList errors={node.errors} />
    </fieldset>
  ),
  Variant: (node, send) => (
    <fieldset className="fb-variant">
      <Legend label={node.label} />
      {byType(variants, node.widget, { node, send })}
      {node.body === null ? null : <NodeView key={node.body.key} node={node.body} send={send} />}
      <ErrorList errors={node.errors} />
    </fieldset>
  ),
  Mount: (node) => (
    <div className="fb-mount">
      <p>{texts.unsupportedMount(node.label)}</p>
      <ErrorList errors={node.errors} />
    </div>
  ),
} satisfies ByType<FormNode, Send>;

const layouts = {
  Section: ({ title, description, collapsible, labels }, props) => {
    const body = (
      <>
        {description === null ? null : <p className="fb-description">{description}</p>}
        <Children {...props} labels={labels} />
      </>
    );
    return collapsible === true ? (
      <details className="fb-section" open={true}>
        <summary>{title}</summary>
        {body}
      </details>
    ) : (
      <section className="fb-section">
        {title === null ? null : <h3>{title}</h3>}
        {body}
      </section>
    );
  },
  Labeled: ({ labels }, props) => <Children {...props} labels={labels} />,
  Money: (_, props) => (
    <div className="fb-field">
      <span className="fb-label">{props.node.label}</span>
      <Children {...props} className="fb-money" />
    </div>
  ),
  Hstack: ({ gap, labels }, props) => (
    <Children {...props} labels={labels} className={`fb-hstack fb-gap-${gap?._type ?? 'Md'}`} />
  ),
  Wizard: (_, props) => <WizardView {...props} />,
  Step: ({ title, labels }, props) => (
    <section className="fb-step">
      <h3>{title}</h3>
      <Children {...props} labels={labels} />
    </section>
  ),
  Tablerow: (_, props) => <Children {...props} className="fb-hstack" />,
  Markdown: ({ markdown }) => <div className="fb-markdown">{markdown}</div>,
  Errors: (_, { node }) => <ErrorList errors={node.errors} />,
  Divider: () => <hr />,
} satisfies ByType<LayoutWidget, Props<LayoutNode>>;

/** A layout's children, under its label style, with its own errors. */
function Children({
  node,
  send,
  labels = null,
  className = '',
}: Props<LayoutNode> & {
  readonly labels?: LabelStyle | null;
  readonly className?: string;
}): ReactNode {
  return (
    <>
      <div className={`fb-children fb-labels-${labels?._type ?? 'Top'} ${className}`}>
        {node.children.map((child) => (
          <NodeView key={child.key} node={child} send={send} />
        ))}
      </div>
      <ErrorList errors={node.errors} />
    </>
  );
}

/**
 * A wizard: one step at a time, the others kept in the tree. A step showing errors is marked, so
 * after a submit the user sees which steps hold what stopped it.
 */
function WizardView({ node, send }: Props<LayoutNode>): ReactNode {
  const [at, setAt] = useState(0);
  const step = Math.min(at, node.children.length - 1);
  const shown = node.children[step];
  return (
    <div className="fb-wizard">
      <ol className="fb-steps">
        {node.children.map((child, index) => (
          <li key={child.key}>
            <button
              type="button"
              aria-current={index === step}
              aria-invalid={showsErrors(child)}
              onClick={() => setAt(index)}
            >
              {child._type === 'Layout' && child.widget._type === 'Step'
                ? child.widget.title
                : index + 1}
            </button>
          </li>
        ))}
      </ol>
      {shown === undefined ? null : <NodeView key={shown.key} node={shown} send={send} />}
      <div className="fb-wizard-nav">
        <button type="button" disabled={step === 0} onClick={() => setAt(step - 1)}>
          {texts.back}
        </button>
        <button
          type="button"
          disabled={step === node.children.length - 1}
          onClick={() => setAt(step + 1)}
        >
          {texts.next}
        </button>
      </div>
      <ErrorList errors={node.errors} />
    </div>
  );
}

const repeats = {
  List: ({ addLabel }, props) => <RowList {...props} addLabel={addLabel} className="fb-list" />,
  Cards: ({ addLabel, title }, props) => (
    <RowList {...props} addLabel={addLabel} title={title} className="fb-cards" />
  ),
  Multiselect: (_, props) => <RowList {...props} addLabel={null} className="fb-list" />,
  Checkboxes: (_, props) => <RowList {...props} addLabel={null} className="fb-list" />,
  Table: ({ addLabel }, props) => <RowTable {...props} addLabel={addLabel} />,
} satisfies ByType<RepeatWidget, Props<RepeatNode>>;

interface RowsProps extends Props<RepeatNode> {
  readonly addLabel: string | null;
}

/** A repeat's rows one under another, each removable, with an add button while it can add. */
function RowList({
  node,
  send,
  addLabel,
  title = null,
  className,
}: RowsProps & { readonly title?: string | null; readonly className: string }): ReactNode {
  return (
    <>
      <ul className={className}>
        {node.rows.map((row) => (
          <li key={row.key}>
            {title === null ? null : <h4>{title}</h4>}
            <NodeView node={row.node} send={send} />
            <RemoveRow repeat={node} row={row} send={send} />
          </li>
        ))}
      </ul>
      <AddRow repeat={node} label={addLabel} send={send} />
    </>
  );
}

/** A repeat's rows as table rows, each `tablerow`'s cells as columns. */
function RowTable({ node, send, addLabel }: RowsProps): ReactNode {
  const header = node.rows[0] === undefined ? [] : cellsOf(node.rows[0]);
  return (
    <>
      <table className="fb-table">
        <thead>
          <tr>
            {header.map((cell) => (
              <th key={cell.key} style={columnStyle(cell)}>
                {cell.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {node.rows.map((row) => (
            <tr key={row.key} className="fb-labels-Hidden">
              {cellsOf(row).map((cell) => (
                <td key={cell.key}>
                  <NodeView node={cell} send={send} />
                </td>
              ))}
              <td>
                <RemoveRow repeat={node} row={row} send={send} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <AddRow repeat={node} label={addLabel} send={send} />
    </>
  );
}

/** A table row's cells: its `tablerow`'s children, or the row's node alone. */
function cellsOf(row: Row): readonly FormNode[] {
  return row.node._type === 'Layout' && row.node.widget._type === 'Tablerow'
    ? row.node.children
    : [row.node];
}

function AddRow({
  repeat,
  label,
  send,
}: {
  readonly repeat: RepeatNode;
  readonly label: string | null;
  readonly send: Send;
}): ReactNode {
  return repeat.canAdd ? (
    <button type="button" onClick={() => send({ _type: 'AddRow', key: repeat.key })}>
      {label ?? texts.add}
    </button>
  ) : null;
}

function RemoveRow({
  repeat,
  row,
  send,
}: {
  readonly repeat: RepeatNode;
  readonly row: Row;
  readonly send: Send;
}): ReactNode {
  return (
    <button
      type="button"
      className="fb-remove"
      aria-label={texts.remove}
      onClick={() => send({ _type: 'RemoveRow', key: repeat.key, row: row.key })}
    >
      {texts.removeMark}
    </button>
  );
}

const variants = {
  /** A case picker writing the tag. */
  Inline: (_, { node, send }) => (
    <div
      className="fb-options fb-horizontal"
      role="radiogroup"
      aria-label={node.label ?? undefined}
    >
      {node.cases.map((each) => (
        <label key={each.value}>
          <input
            type="radio"
            name={node.key}
            checked={each.value === node.active}
            onChange={() =>
              send({ _type: 'Set', key: node.key, value: JSON.stringify(each.value) })
            }
          />
          {each.label}
        </label>
      ))}
    </div>
  ),
  /** The active case only: its tag is written elsewhere. */
  Panel: ({ title }) => (title === null ? null : <h4>{title}</h4>),
} satisfies ByType<VariantWidget, Props<VariantNode>>;

function Legend({ label }: { readonly label: string | null }): ReactNode {
  return label === null ? null : <legend>{label}</legend>;
}

/** What a parent widget reads of a child, as the child's wrapper's style. */
function placed(parent: ParentUi): CSSProperties {
  return byType(placements, parent, undefined);
}

const placements = {
  Section: ({ span }) => (span === null ? {} : { gridColumn: `span ${span}` }),
  Hstack: ({ grow }) => (grow === null ? {} : { flexGrow: grow }),
  /** A column's width is the table's to draw, on its header (`columnStyle`). */
  Tablerow: () => ({}),
} satisfies ByType<ParentUi, undefined, CSSProperties>;

/** A table column's style: its width, as the column's cell's `ui.parent` says. */
function columnStyle(cell: FormNode): CSSProperties | undefined {
  return cell.parent?._type === 'Tablerow' && cell.parent.width !== null
    ? { width: `${cell.parent.width}%` }
    : undefined;
}

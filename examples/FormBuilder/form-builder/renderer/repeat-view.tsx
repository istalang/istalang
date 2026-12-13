/**
 * A repeat's rows, drawn by its widget: one under another, as cards, or as a table. Each row gets a
 * remove button, and the repeat an add button while `canAdd`; rows animate in and out
 * (presence.ts).
 *
 * - A multiselect or checkboxes repeat draws its rows' choices as selects: the tree gives choices
 *   per row only, so there is nothing to draw an unchecked box from.
 * - A table draws its rows' `tablerow` cells as columns, headed by the first row's labels, with
 *   the cells' own labels for assistive tech only.
 * - The node view draws a row's nodes (`draw`), so this module needs no import of it, which would
 *   be a cycle.
 */

import { type LucideIcon, Plus, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { CSSProperties, ReactNode } from 'react';
import { type ByType, byType } from './dispatch.ts';
import { fade, pop, reveal } from './presence.ts';
import { addButton, iconButton } from './styles.ts';
import { texts } from './texts.ts';
import type { FormNode, LabelStyle, RepeatNode, RepeatWidget, Row, Send } from './tree.ts';

interface RepeatProps {
  readonly node: RepeatNode;
  readonly send: Send;
  /** Draws a row's node, its fields' labels as `labels` says. */
  readonly draw: (node: FormNode, labels: LabelStyle['_type']) => ReactNode;
}

/** `node`'s rows, as its widget draws them. */
export function RepeatRows(props: RepeatProps): ReactNode {
  return byType(repeats, props.node.widget, props);
}

const repeats = {
  List: ({ addLabel }, props) => <RowList {...props} addLabel={addLabel} />,
  Cards: ({ addLabel, title }, props) => <RowCards {...props} addLabel={addLabel} title={title} />,
  Multiselect: (_, props) => <RowList {...props} addLabel={null} />,
  Checkboxes: (_, props) => <RowList {...props} addLabel={null} />,
  Table: ({ addLabel }, props) => <RowTable {...props} addLabel={addLabel} />,
} satisfies ByType<RepeatWidget, RepeatProps>;

interface RowsProps extends RepeatProps {
  readonly addLabel: string | null;
}

/** A repeat's rows one under another, each removable, with an add button while it can add. */
function RowList({ node, send, draw, addLabel }: RowsProps): ReactNode {
  return (
    <div className="grid gap-3">
      <ul className="grid empty:hidden">
        <AnimatePresence initial={false}>
          {node.rows.map((row) => (
            <motion.li key={row.key} {...reveal}>
              <div className="flex items-start gap-2 pb-2">
                <div className="min-w-0 flex-1">{draw(row.node, 'Top')}</div>
                <RemoveRow repeat={node} row={row} send={send} icon={X} />
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <AddRow repeat={node} label={addLabel} send={send} />
    </div>
  );
}

/** A repeat's rows as cards in a grid, each titled and removable. */
function RowCards({
  node,
  send,
  draw,
  addLabel,
  title,
}: RowsProps & { readonly title: string | null }): ReactNode {
  return (
    <div className="grid gap-3">
      <ul className="grid gap-3 empty:hidden sm:grid-cols-2">
        <AnimatePresence initial={false}>
          {node.rows.map((row, index) => (
            <motion.li
              key={row.key}
              {...pop}
              layout={true}
              className="grid gap-4 rounded-fb border border-fb-line bg-fb-surface p-4 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-fb-ink">
                  {title ?? texts.card(index + 1)}
                </span>
                <RemoveRow repeat={node} row={row} send={send} icon={Trash2} />
              </div>
              {draw(row.node, 'Top')}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <AddRow repeat={node} label={addLabel} send={send} />
    </div>
  );
}

/** A repeat's rows as table rows, each `tablerow`'s cells as columns. */
function RowTable({ node, send, draw, addLabel }: RowsProps): ReactNode {
  const header = node.rows[0] === undefined ? [] : cellsOf(node.rows[0]);
  return (
    <div className="grid gap-3">
      {node.rows.length === 0 ? null : (
        <div className="overflow-x-auto rounded-fb border border-fb-line">
          <table className="w-full text-sm">
            <thead className="bg-fb-sunken text-start text-xs font-medium tracking-wide text-fb-muted uppercase">
              <tr>
                {header.map((cell) => (
                  <th key={cell.key} className="px-3 py-2.5 text-start" style={columnStyle(cell)}>
                    {cell.label}
                  </th>
                ))}
                <th className="w-12">
                  <span className="sr-only">{texts.remove}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-fb-line">
              <AnimatePresence initial={false}>
                {node.rows.map((row) => (
                  <motion.tr key={row.key} {...fade}>
                    {cellsOf(row).map((cell) => (
                      <td key={cell.key} className="min-w-32 px-2 py-2 align-top">
                        {draw(cell, 'Hidden')}
                      </td>
                    ))}
                    <td className="px-2 py-2 align-top">
                      <RemoveRow repeat={node} row={row} send={send} icon={X} />
                    </td>
                  </motion.tr>
                ))}
              </AnimatePresence>
            </tbody>
          </table>
        </div>
      )}
      <AddRow repeat={node} label={addLabel} send={send} />
    </div>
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
    <button
      type="button"
      className={addButton}
      onClick={() => send({ _type: 'AddRow', key: repeat.key })}
    >
      <Plus aria-hidden={true} className="size-4" />
      {label ?? texts.add}
    </button>
  ) : null;
}

/** A row's remove button, its icon chosen by the widget drawing the row. */
function RemoveRow({
  repeat,
  row,
  send,
  icon: Icon,
}: {
  readonly repeat: RepeatNode;
  readonly row: Row;
  readonly send: Send;
  readonly icon: LucideIcon;
}): ReactNode {
  return (
    <button
      type="button"
      className={iconButton}
      aria-label={texts.remove}
      title={texts.remove}
      onClick={() => send({ _type: 'RemoveRow', key: repeat.key, row: row.key })}
    >
      <Icon aria-hidden={true} className="size-4" />
    </button>
  );
}

/** A table column's style: its width, as the column's cell's `ui.parent` says. */
function columnStyle(cell: FormNode): CSSProperties | undefined {
  return cell.parent?._type === 'Tablerow' && cell.parent.width !== null
    ? { width: `${cell.parent.width}%` }
    : undefined;
}

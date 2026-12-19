/**
 * A view's drawing, as the renderer reads it: its root component's node, children nested below
 * (kit/screen.ista). Each node is drawn by its component's React side (`UIS`, one per component of
 * components.ts, so a component with none fails to compile), given each prop as its kind draws it
 * (kit/ui.ts `Drawn`): what a person does is handed on with the field path it lands on
 * (`/children/1/value`), which the view's ista decides.
 *
 * - **A checking button is blocked** while any input of the drawing shows an error (`Blocked`):
 *   the errors are each input's own (`Ui.errors`), derived from the drawing.
 * - `textOf` reads a drawing as one line of text, its nodes in order, for tests.
 */

import type { ReactNode } from 'react';
import type { COMPONENTS, Node } from './components.ts';
import { badgeUi } from './content/badge/badge.tsx';
import { personNameUi } from './content/person-name/person-name.tsx';
import { statUi } from './content/stat/stat.tsx';
import { textUi } from './content/text/text.tsx';
import { buttonUi } from './inputs/button/button.tsx';
import { dateFieldUi } from './inputs/date-field/date-field.tsx';
import { numberFieldUi } from './inputs/number-field/number-field.tsx';
import { textFieldUi } from './inputs/text-field/text-field.tsx';
import { toggleUi } from './inputs/toggle/toggle.tsx';
import { type Kind, kindOf } from './kit/props.ts';
import type { Component } from './kit/schema.ts';
import { Blocked, type Child, type Ui } from './kit/ui.ts';
import { cardUi } from './layout/card/card.tsx';
import { columnUi } from './layout/column/column.tsx';
import { rowUi } from './layout/row/row.tsx';
import { sectionUi } from './layout/section/section.tsx';
import { tableUi } from './layout/table/table.tsx';
import { tableRowUi } from './layout/table-row/table-row.tsx';
import { whenUi } from './layout/when/when.tsx';

type Kit = (typeof COMPONENTS)[number];

/** Each component's React side, by its name. */
export const UIS: { readonly [C in Kit as C['name']]: Ui<C> } = {
  TextField: textFieldUi,
  DateField: dateFieldUi,
  NumberField: numberFieldUi,
  Toggle: toggleUi,
  Button: buttonUi,
  Badge: badgeUi,
  Stat: statUi,
  PersonName: personNameUi,
  Text: textUi,
  Card: cardUi,
  Section: sectionUi,
  Table: tableUi,
  TableRow: tableRowUi,
  Row: rowUi,
  Column: columnUi,
  When: whenUi,
};

/** `node`'s component's React side, as any component's: the table holds one per name. */
const uiFor = (node: Node) => UIS[node._type] as unknown as Ui<Component>;

/** A node's props by name, as they cross. */
const fieldsOf = (node: Node) => node as unknown as Readonly<Record<string, unknown>>;

/** The nodes below `node`, with each one's path. */
function childrenOf(node: Node, path: string): readonly (readonly [string, Node])[] {
  const fields = fieldsOf(node);
  return Object.entries(uiFor(node).component.props)
    .filter(([, prop]) => kindOf(prop) === 'children')
    .flatMap(([key]) =>
      (fields[key] as readonly Node[]).map(
        (child, index) => [`${path}/${key}/${index}`, child] as const,
      ),
    );
}

const errorsOf = (node: Node) => uiFor(node).errors?.(node as never) ?? [];

/** Whether `node`, or a node below it, shows an error. */
const showsError = (node: Node, path: string): boolean =>
  errorsOf(node).length > 0 ||
  childrenOf(node, path).some(([below, child]) => showsError(child, below));

/** What the person does to a drawing, by the field path it lands on. */
export interface DrawingActions {
  /** Settles once the edit is done with (its view drew it). */
  readonly edit: (path: string, value: unknown) => Promise<unknown>;
  readonly press: (path: string) => void;
}

/** Each kind of prop as its view is given it (kit/ui.ts `DrawnOf`), from what crossed at `at`. */
const drawnProps = {
  reactive: (value) => value,
  bind: (value, at, actions) => ({ value, edit: (edited: unknown) => actions.edit(at, edited) }),
  action: (_value, at, actions) => () => actions.press(at),
  children: (value, at, actions) =>
    (value as readonly Node[]).map(
      (child, index): Child => ({
        path: `${at}/${index}`,
        element: <NodeView actions={actions} key={index} node={child} path={`${at}/${index}`} />,
      }),
    ),
} satisfies Record<Kind, (value: unknown, at: string, actions: DrawingActions) => unknown>;

/** `node`, at `path`, as its component's view draws it. */
function NodeView({
  node,
  path,
  actions,
}: {
  readonly node: Node;
  readonly path: string;
  readonly actions: DrawingActions;
}): ReactNode {
  const ui = uiFor(node);
  const fields = fieldsOf(node);
  const drawn = Object.fromEntries(
    Object.entries(ui.component.props).map(([key, prop]) => [
      key,
      drawnProps[kindOf(prop)](fields[key], `${path}/${key}`, actions),
    ]),
  );
  return ui.view({ ...drawn, errors: errorsOf(node) } as never);
}

/** `drawing`, a view's root node, as React elements; nothing before its view first drew. */
export function DrawingView({
  drawing,
  actions,
}: {
  readonly drawing: Node | null;
  readonly actions: DrawingActions;
}) {
  if (drawing === null) {
    return null;
  }
  return (
    <Blocked.Provider value={showsError(drawing, '')}>
      <NodeView actions={actions} node={drawing} path="" />
    </Blocked.Provider>
  );
}

/** Each node of `node` in order, as a line of text each; those reading as nothing left out. */
function linesOf(node: Node, path: string): readonly string[] {
  const line = uiFor(node).text(node as never, errorsOf(node));
  return [
    ...(line === '' ? [] : [line]),
    ...childrenOf(node, path).flatMap(([below, child]) => linesOf(child, below)),
  ];
}

/** `drawing` as one line of text, its nodes in order. */
export const textOf = (drawing: Node | null | undefined): string =>
  drawing ? linesOf(drawing, '').join(' | ') : '';

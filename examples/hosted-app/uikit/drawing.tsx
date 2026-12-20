/**
 * A view's drawing, as the renderer reads it: its root component's node, the components nested in
 * it below (kit/screen.schema.ts). Each node is drawn by its component's React side (`UIS`, one per
 * component of components.ts, so a component with none fails to compile), given each prop as its
 * kind draws it (kit/ui.ts `Drawn`): what a person does is handed on with the field path it lands
 * on (`/children/1/value`), which the view's ista decides.
 *
 * - Every prop holding components (`nested`, a container's children or a slot) is reached alike, so
 *   `textOf` reads a drawing's nodes in order wherever they sit.
 */

import type { ReactNode } from 'react';
import { actionsUi } from './actions/actions/actions.tsx';
import { buttonUi } from './actions/button/button.tsx';
import { iconButtonUi } from './actions/icon-button/icon-button.tsx';
import { menuUi } from './actions/menu/menu.tsx';
import { menuGroupUi } from './actions/menu-group/menu-group.tsx';
import { menuItemUi } from './actions/menu-item/menu-item.tsx';
import type { COMPONENTS, Node } from './components.ts';
import { avatarUi } from './content/avatar/avatar.tsx';
import { avatarGroupUi } from './content/avatar-group/avatar-group.tsx';
import { badgeUi } from './content/badge/badge.tsx';
import { captionUi } from './content/caption/caption.tsx';
import { codeUi } from './content/code/code.tsx';
import { emptyStateUi } from './content/empty-state/empty-state.tsx';
import { headingUi } from './content/heading/heading.tsx';
import { statUi } from './content/stat/stat.tsx';
import { textUi } from './content/text/text.tsx';
import { alertUi } from './feedback/alert/alert.tsx';
import { progressUi } from './feedback/progress/progress.tsx';
import { spinnerUi } from './feedback/spinner/spinner.tsx';
import { checkboxUi } from './inputs/checkbox/checkbox.tsx';
import { checkboxGroupUi } from './inputs/choices/checkbox-group/checkbox-group.tsx';
import { radioGroupUi } from './inputs/choices/radio-group/radio-group.tsx';
import { segmentedControlUi } from './inputs/choices/segmented-control/segmented-control.tsx';
import { multiSelectUi } from './inputs/choices/select/multi-select/multi-select.tsx';
import { singleSelectUi } from './inputs/choices/select/single-select/single-select.tsx';
import { datePickerUi } from './inputs/date-picker/date-picker.tsx';
import { fileUploadUi } from './inputs/files/file-upload/file-upload.tsx';
import { multiFileUploadUi } from './inputs/files/multi-file-upload/multi-file-upload.tsx';
import { formUi } from './inputs/form/form.tsx';
import { numberInputUi } from './inputs/number-input/number-input.tsx';
import { switchUi } from './inputs/switch/switch.tsx';
import { textAreaUi } from './inputs/text-area/text-area.tsx';
import { textInputUi } from './inputs/text-input/text-input.tsx';
import { type Kind, kindOf, leftOut, type Prop } from './kit/props.ts';
import type { Component } from './kit/schema.ts';
import type { Child, Ui } from './kit/ui.ts';
import { cardUi } from './layout/card/card.tsx';
import { gridUi } from './layout/grid/grid.tsx';
import { pageUi } from './layout/page/page.tsx';
import { rowUi } from './layout/row/row.tsx';
import { sectionUi } from './layout/section/section.tsx';
import { separatorUi } from './layout/separator/separator.tsx';
import { stackUi } from './layout/stack/stack.tsx';
import { whenUi } from './layout/when/when.tsx';
import { breadcrumbUi } from './navigation/breadcrumb/breadcrumb.tsx';
import { breadcrumbsUi } from './navigation/breadcrumbs/breadcrumbs.tsx';
import { linkUi } from './navigation/link/link.tsx';
import { paginationUi } from './navigation/pagination/pagination.tsx';
import { stepsUi } from './navigation/steps/steps.tsx';
import { tabPanelUi } from './navigation/tab-panel/tab-panel.tsx';
import { tabsUi } from './navigation/tabs/tabs.tsx';
import { dialogUi } from './overlays/dialog/dialog.tsx';
import { tooltipUi } from './overlays/tooltip/tooltip.tsx';
import { descriptionItemUi } from './records/description-item/description-item.tsx';
import { descriptionListUi } from './records/description-list/description-list.tsx';
import { listUi } from './records/list/list.tsx';
import { listItemUi } from './records/list-item/list-item.tsx';
import { tableUi } from './records/table/table.tsx';
import { tableRowUi } from './records/table-row/table-row.tsx';
import { timelineUi } from './records/timeline/timeline.tsx';
import { timelineItemUi } from './records/timeline-item/timeline-item.tsx';

type Kit = (typeof COMPONENTS)[number];

/** Each component's React side, by its name. */
export const UIS: { readonly [C in Kit as C['name']]: Ui<C> } = {
  Button: buttonUi,
  IconButton: iconButtonUi,
  Actions: actionsUi,
  Menu: menuUi,
  MenuItem: menuItemUi,
  MenuGroup: menuGroupUi,
  TextInput: textInputUi,
  TextArea: textAreaUi,
  NumberInput: numberInputUi,
  DatePicker: datePickerUi,
  Checkbox: checkboxUi,
  Switch: switchUi,
  Form: formUi,
  SingleSelect: singleSelectUi,
  MultiSelect: multiSelectUi,
  RadioGroup: radioGroupUi,
  CheckboxGroup: checkboxGroupUi,
  SegmentedControl: segmentedControlUi,
  FileUpload: fileUploadUi,
  MultiFileUpload: multiFileUploadUi,
  Heading: headingUi,
  Text: textUi,
  Caption: captionUi,
  Code: codeUi,
  Tooltip: tooltipUi,
  Badge: badgeUi,
  Stat: statUi,
  Avatar: avatarUi,
  AvatarGroup: avatarGroupUi,
  Table: tableUi,
  TableRow: tableRowUi,
  List: listUi,
  ListItem: listItemUi,
  DescriptionList: descriptionListUi,
  DescriptionItem: descriptionItemUi,
  Timeline: timelineUi,
  TimelineItem: timelineItemUi,
  Page: pageUi,
  Card: cardUi,
  Grid: gridUi,
  Separator: separatorUi,
  Section: sectionUi,
  Row: rowUi,
  Stack: stackUi,
  When: whenUi,
  EmptyState: emptyStateUi,
  Link: linkUi,
  Pagination: paginationUi,
  Steps: stepsUi,
  Tabs: tabsUi,
  TabPanel: tabPanelUi,
  Breadcrumbs: breadcrumbsUi,
  Breadcrumb: breadcrumbUi,
  Alert: alertUi,
  Progress: progressUi,
  Spinner: spinnerUi,
  Dialog: dialogUi,
};

/** `node`'s component's React side, as any component's: the table holds one per name. */
const uiFor = (node: Node) => UIS[node._type] as unknown as Ui<Component>;

/** A node's props by name, as they cross. */
const fieldsOf = (node: Node) => node as unknown as Readonly<Record<string, unknown>>;

/** The nodes nested in `node`, in its props' order, with each one's path. */
function nestedOf(node: Node, path: string): readonly (readonly [string, Node])[] {
  const fields = fieldsOf(node);
  return Object.entries(uiFor(node).component.props)
    .filter(([, prop]) => kindOf(prop) === 'nested')
    .flatMap(([key]) =>
      (fields[key] as readonly Node[]).map(
        (child, index) => [`${path}/${key}/${index}`, child] as const,
      ),
    );
}

/** What the person does to a drawing, by the field path it lands on. */
export interface DrawingActions {
  /** Settles once the edit is done with (its view drew it). */
  readonly edit: (path: string, value: unknown) => Promise<unknown>;
  readonly press: (path: string) => void;
}

/** Each kind of prop as its view is given it (kit/ui.ts `DrawnOf`), from what crossed at `at`: an
 * optional editable or action left out crossed as `null`, and is given as `null` (an editable that
 * isn't optional may hold `null` itself, an input with nothing picked). */
const drawnProps = {
  reactive: (value) => value,
  editable: (value, at, actions, prop) =>
    leftOut(prop, value) ? null : { value, edit: (edited: unknown) => actions.edit(at, edited) },
  action: (value, at, actions, prop) => (leftOut(prop, value) ? null : () => actions.press(at)),
  nested: (value, at, actions) =>
    (value as readonly Node[]).map(
      (child, index): Child => ({
        path: `${at}/${index}`,
        node: child,
        element: <NodeView actions={actions} key={index} node={child} path={`${at}/${index}`} />,
      }),
    ),
} satisfies Record<
  Kind,
  (value: unknown, at: string, actions: DrawingActions, prop: Prop) => unknown
>;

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
      drawnProps[kindOf(prop)](fields[key], `${path}/${key}`, actions, prop),
    ]),
  );
  return ui.view(drawn as never);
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
  return <NodeView actions={actions} node={drawing} path="" />;
}

/**
 * Every node of `drawing` with its path, where an edit or a press to it lands, the root first, each
 * before the nodes nested in it.
 */
export function placedNodesOf(
  drawing: Node | null | undefined,
): readonly (readonly [path: string, node: Node])[] {
  const below = (node: Node, path: string): readonly (readonly [string, Node])[] => [
    [path, node],
    ...nestedOf(node, path).flatMap(([at, child]) => below(child, at)),
  ];
  return drawing ? below(drawing, '') : [];
}

/** Every node of `drawing`, the root first, each before the nodes nested in it. */
export const nodesOf = (drawing: Node | null | undefined): readonly Node[] =>
  placedNodesOf(drawing).map(([, node]) => node);

/** `drawing` as one line of text, its nodes in order. */
export const textOf = (drawing: Node | null | undefined): string =>
  nodesOf(drawing)
    .map((node) => uiFor(node).text(node as never))
    .filter((line) => line !== '')
    .join(' | ');

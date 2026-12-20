/**
 * The kit's catalog: every component by group (a group may sit in another's folder:
 * `inputs/choices`), and every kit type its props hold, by the folder each lives in. The generator
 * writes ista for each (kit/codegen/generate.ts): a component's at `<group>/<folder>/<folder>.ista`, a
 * type's at `<folder>/<name>.ista`; a drawing's nodes are its
 * components' (`Node`), so a component's React view is required by the type of the renderer's table
 * (drawing.tsx).
 */

import { actions } from './actions/actions/actions.schema.ts';
import { button, buttonVariant } from './actions/button/button.schema.ts';
import { iconButton } from './actions/icon-button/icon-button.schema.ts';
import { menu } from './actions/menu/menu.schema.ts';
import { menuGroup } from './actions/menu-group/menu-group.schema.ts';
import { menuItem } from './actions/menu-item/menu-item.schema.ts';
import { avatar } from './content/avatar/avatar.schema.ts';
import { avatarGroup } from './content/avatar-group/avatar-group.schema.ts';
import { badge } from './content/badge/badge.schema.ts';
import { caption } from './content/caption/caption.schema.ts';
import { code } from './content/code/code.schema.ts';
import { emptyState } from './content/empty-state/empty-state.schema.ts';
import { heading } from './content/heading/heading.schema.ts';
import { change, direction, stat } from './content/stat/stat.schema.ts';
import { text } from './content/text/text.schema.ts';
import { alert } from './feedback/alert/alert.schema.ts';
import { progress } from './feedback/progress/progress.schema.ts';
import { spinner } from './feedback/spinner/spinner.schema.ts';
import { checkbox } from './inputs/checkbox/checkbox.schema.ts';
import { checkboxGroup } from './inputs/choices/checkbox-group/checkbox-group.schema.ts';
import { choiceLayout, radioGroup } from './inputs/choices/radio-group/radio-group.schema.ts';
import { segmentedControl } from './inputs/choices/segmented-control/segmented-control.schema.ts';
import { multiSelect } from './inputs/choices/select/multi-select/multi-select.schema.ts';
import { singleSelect } from './inputs/choices/select/single-select/single-select.schema.ts';
import { dateMode, datePicker } from './inputs/date-picker/date-picker.schema.ts';
import { fileUpload } from './inputs/files/file-upload/file-upload.schema.ts';
import { multiFileUpload } from './inputs/files/multi-file-upload/multi-file-upload.schema.ts';
import { uploadVariant } from './inputs/files/upload-props.ts';
import { form } from './inputs/form/form.schema.ts';
import { numberFormat, numberInput } from './inputs/number-input/number-input.schema.ts';
import { switchInput } from './inputs/switch/switch.schema.ts';
import { textArea } from './inputs/text-area/text-area.schema.ts';
import { textInput, textKind } from './inputs/text-input/text-input.schema.ts';
import { covering, input, output } from './kit/screen.schema.ts';
import { showToast, toastDuration } from './kit/toast.schema.ts';
import type { WireNode } from './kit/wire.ts';
import { card, cardVariant } from './layout/card/card.schema.ts';
import { grid } from './layout/grid/grid.schema.ts';
import { page, pageWidth } from './layout/page/page.schema.ts';
import { row } from './layout/row/row.schema.ts';
import { section } from './layout/section/section.schema.ts';
import { orientation, separator } from './layout/separator/separator.schema.ts';
import { stack } from './layout/stack/stack.schema.ts';
import { when } from './layout/when/when.schema.ts';
import { breadcrumb } from './navigation/breadcrumb/breadcrumb.schema.ts';
import { breadcrumbs } from './navigation/breadcrumbs/breadcrumbs.schema.ts';
import { link } from './navigation/link/link.schema.ts';
import { pagination } from './navigation/pagination/pagination.schema.ts';
import { steps } from './navigation/steps/steps.schema.ts';
import { tabPanel } from './navigation/tab-panel/tab-panel.schema.ts';
import { tabs } from './navigation/tabs/tabs.schema.ts';
import { dialog } from './overlays/dialog/dialog.schema.ts';
import { tooltip } from './overlays/tooltip/tooltip.schema.ts';
import { descriptionItem } from './records/description-item/description-item.schema.ts';
import { descriptionList } from './records/description-list/description-list.schema.ts';
import { list } from './records/list/list.schema.ts';
import { listItem } from './records/list-item/list-item.schema.ts';
import {
  columnPriority,
  columnWidth,
  table,
  tableColumn,
  tableSort,
} from './records/table/table.schema.ts';
import { tableRow } from './records/table-row/table-row.schema.ts';
import { timeline, timelineOrder } from './records/timeline/timeline.schema.ts';
import { timelineItem } from './records/timeline-item/timeline-item.schema.ts';
import { align } from './values/align/align.schema.ts';
import { icon } from './values/icon/icon.schema.ts';
import { justify } from './values/justify/justify.schema.ts';
import { option, optionGroup } from './values/option/option.schema.ts';
import { size } from './values/size/size.schema.ts';
import { span } from './values/span/span.schema.ts';
import { tone } from './values/tone/tone.schema.ts';

export const GROUPS = {
  actions: [button, iconButton, actions, menu, menuItem, menuGroup],
  inputs: [textInput, textArea, numberInput, datePicker, checkbox, switchInput, form],
  'inputs/choices': [radioGroup, checkboxGroup, segmentedControl],
  'inputs/choices/select': [singleSelect, multiSelect],
  'inputs/files': [fileUpload, multiFileUpload],
  content: [heading, text, caption, code, badge, stat, avatar, avatarGroup, emptyState],
  records: [
    table,
    tableRow,
    list,
    listItem,
    descriptionList,
    descriptionItem,
    timeline,
    timelineItem,
  ],
  layout: [page, section, card, grid, row, stack, separator, when],
  navigation: [link, pagination, steps, tabs, tabPanel, breadcrumbs, breadcrumb],
  feedback: [alert, progress, spinner],
  overlays: [tooltip, dialog],
} as const;

/** Each kit type by the folder its module is generated in. */
export const TYPES = {
  'values/tone': [tone],
  'values/size': [size],
  'values/span': [span],
  'values/align': [align],
  'values/justify': [justify],
  'values/icon': [icon],
  'values/option': [option, optionGroup],
  'actions/button': [buttonVariant],
  'content/stat': [direction, change],
  'records/table': [columnWidth, columnPriority, tableColumn, tableSort],
  'records/timeline': [timelineOrder],
  'inputs/text-input': [textKind],
  'inputs/number-input': [numberFormat],
  'inputs/date-picker': [dateMode],
  'inputs/choices/radio-group': [choiceLayout],
  'inputs/files': [uploadVariant],
  'layout/card': [cardVariant],
  'layout/page': [pageWidth],
  'layout/separator': [orientation],
  kit: [toastDuration, input, covering, output],
} as const;

/** Each extern the kit declares by the folder its module is generated in. */
export const EXTERNS = {
  kit: [showToast],
} as const;

type Kit = (typeof GROUPS)[keyof typeof GROUPS][number];

export const COMPONENTS: readonly Kit[] = Object.values(GROUPS).flat();

/** A drawn node: one of the kit's components, tagged `_type`, its props as they cross. */
export type Node = { readonly [C in Kit as C['name']]: WireNode<C, Nodes> }[Kit['name']];

/** Whether a nested node is a `type` one, read as it: a container reading its children's kind. */
export const isNode = <T extends Node['_type']>(
  node: { readonly _type: string },
  type: T,
): node is Extract<Node, { _type: T }> => node._type === type;

/** The nodes below one: an interface, so `Node` may name itself through it. */
interface Nodes extends ReadonlyArray<Node> {}

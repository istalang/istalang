// The widget registry, as the generator needs it, and the runtime modules a generated module imports.
// enum: the Istalang enum; variant: its variant; ui: ui props with their Istalang types;
// provides: context variables the widget adds; childUi: what it reads from ui.parent.

export interface WidgetInfo {
  enumName: string;
  variant: string;
  ui: Record<string, string>;
  provides?: string[];
  childUi?: Record<string, string>;
}
const W = (
  enumName: string,
  variant: string,
  ui: Record<string, string> = {},
  extra: Partial<WidgetInfo> = {},
): WidgetInfo => ({ enumName, variant, ui, ...extra });
const LABELS = { labels: 'LabelStyle?' };
export const WIDGETS: Record<string, WidgetInfo> = {
  input: W('FieldWidget', 'Input', { placeholder: 'String?' }),
  textarea: W('FieldWidget', 'Textarea', { rows: 'Int?' }),
  select: W('FieldWidget', 'Select', { placeholder: 'String?' }),
  autocomplete: W(
    'FieldWidget',
    'Autocomplete',
    { placeholder: 'String?' },
    { provides: ['search'] },
  ),
  radio: W('FieldWidget', 'Radio', { orientation: 'Orientation?' }),
  segmented: W('FieldWidget', 'Segmented'),
  checkbox: W('FieldWidget', 'Checkbox'),
  toggle: W('FieldWidget', 'Toggle'),
  datepicker: W('FieldWidget', 'Datepicker'),
  upload: W('FieldWidget', 'Upload', { dropzone: 'Bool?' }),
  choice: W('FieldWidget', 'Choice'),
  raw: W('FieldWidget', 'Raw'),
  multiselect: W('RepeatWidget', 'Multiselect', { placeholder: 'String?' }),
  checkboxes: W('RepeatWidget', 'Checkboxes', { orientation: 'Orientation?' }),
  list: W('RepeatWidget', 'List', { addLabel: 'String?', reorderable: 'Bool?' }),
  table: W('RepeatWidget', 'Table', { addLabel: 'String?' }),
  cards: W('RepeatWidget', 'Cards', { addLabel: 'String?', title: 'String?' }),
  inline: W('VariantWidget', 'Inline'),
  panel: W('VariantWidget', 'Panel', { title: 'String?' }),
  section: W(
    'LayoutWidget',
    'Section',
    { title: 'String?', description: 'String?', collapsible: 'Bool?', ...LABELS },
    { childUi: { span: 'Int?' } },
  ),
  labeled: W('LayoutWidget', 'Labeled', { ...LABELS }),
  money: W('LayoutWidget', 'Money'),
  hstack: W('LayoutWidget', 'Hstack', { gap: 'Gap?', ...LABELS }, { childUi: { grow: 'Float?' } }),
  wizard: W('LayoutWidget', 'Wizard'),
  step: W('LayoutWidget', 'Step', { title: 'String', ...LABELS }),
  tablerow: W('LayoutWidget', 'Tablerow', {}, { childUi: { width: 'Int?' } }),
  markdown: W('LayoutWidget', 'Markdown', { markdown: 'String' }),
  errors: W('LayoutWidget', 'Errors'),
  divider: W('LayoutWidget', 'Divider'),
};
// String-valued enum ui props: their JSON value names an enum variant.
export const ENUM_PROPS: Record<string, string> = {
  labels: 'LabelStyle',
  orientation: 'Orientation',
  gap: 'Gap',
};

// The runtime's modules, each with the names a generated module may import from it, in the order it
// imports them: the std's graph first, then this library's modules, by their paths in it.
export const GRAPH = { module: '/std/reactives', names: ['Graph'] };
export const RUNTIME = [
  {
    path: 'forms/model',
    names: [
      'Field',
      'Group',
      'Variant',
      'Hidden',
      'Local',
      'Dynamic',
      'Date',
      'DateTime',
      'FileId',
    ],
  },
  { path: 'forms/list', names: ['List'] },
  { path: 'forms/place', names: ['ViewNode'] },
  { path: 'forms/thunk', names: ['eval', 'Thunk'] },
  { path: 'forms/repeat-views', names: ['RepeatView', 'Recompute'] },
  { path: 'forms/variant-views', names: ['VariantView', 'CaseView'] },
  {
    path: 'forms/views',
    names: ['Options', 'Item', 'Choice', 'FieldView', 'LayoutView', 'MountView', 'DynamicView'],
  },
  {
    path: 'forms/tree',
    names: [
      'FieldWidget',
      'ValueKind',
      'RepeatWidget',
      'VariantWidget',
      'LayoutWidget',
      'ParentUi',
      'LabelStyle',
      'Orientation',
      'Gap',
    ],
  },
  { path: 'forms/form', names: ['Form', 'User', 'Problems'] },
];

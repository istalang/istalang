/**
 * The tree a served form shows (`forms/tree.ista`), as its host receives it: each enum value a JSON
 * object tagged by `_type`, each optional `null`, an Int a `bigint` and a Float a `number`. The
 * Istalang module is the authority; these types
 * restate it at the language boundary, where TypeScript can't import it.
 */

/** An enum value as the host sees it. */
type Tagged<T extends string, Fields extends object = Record<never, never>> = {
  readonly _type: T;
} & {
  readonly [K in keyof Fields]: Fields[K];
};

export type LabelStyle = Tagged<'Top'> | Tagged<'Start'> | Tagged<'Hidden'>;
type Orientation = Tagged<'Horizontal'> | Tagged<'Vertical'>;
export type Gap = Tagged<'Sm'> | Tagged<'Md'> | Tagged<'Lg'>;

export type ValueKind =
  | Tagged<'Text'>
  | Tagged<'Number'>
  | Tagged<'Integer'>
  | Tagged<'Boolean'>
  | Tagged<'Date'>
  | Tagged<'Datetime'>
  | Tagged<'File'>;

export type FieldWidget =
  | Tagged<'Input', { placeholder: string | null }>
  | Tagged<'Textarea', { rows: bigint | null }>
  | Tagged<'Select', { placeholder: string | null }>
  | Tagged<'Autocomplete', { placeholder: string | null }>
  | Tagged<'Radio', { orientation: Orientation | null }>
  | Tagged<'Segmented'>
  | Tagged<'Checkbox'>
  | Tagged<'Toggle'>
  | Tagged<'Datepicker'>
  | Tagged<'Upload', { dropzone: boolean | null }>
  | Tagged<'Choice'>
  | Tagged<'Raw'>;

export type RepeatWidget =
  | Tagged<'Multiselect', { placeholder: string | null }>
  | Tagged<'Checkboxes', { orientation: Orientation | null }>
  | Tagged<'List', { addLabel: string | null; reorderable: boolean | null }>
  | Tagged<'Table', { addLabel: string | null }>
  | Tagged<'Cards', { addLabel: string | null; title: string | null }>;

export type VariantWidget = Tagged<'Inline'> | Tagged<'Panel', { title: string | null }>;

export type LayoutWidget =
  | Tagged<
      'Section',
      {
        title: string | null;
        description: string | null;
        collapsible: boolean | null;
        labels: LabelStyle | null;
      }
    >
  | Tagged<'Labeled', { labels: LabelStyle | null }>
  | Tagged<'Money'>
  | Tagged<'Hstack', { gap: Gap | null; labels: LabelStyle | null }>
  | Tagged<'Wizard'>
  | Tagged<'Step', { title: string; labels: LabelStyle | null }>
  | Tagged<'Tablerow'>
  | Tagged<'Markdown', { markdown: string }>
  | Tagged<'Errors'>
  | Tagged<'Divider'>;

export type ParentUi =
  | Tagged<'Section', { span: bigint | null }>
  | Tagged<'Hstack', { grow: number | null }>
  | Tagged<'Tablerow', { width: bigint | null }>;

/** A choice: its value JSON-encoded, as `Set` sends it. */
interface Option {
  readonly value: string;
  readonly label: string;
}

export interface Row {
  readonly key: string;
  readonly node: FormNode;
}

interface Shown {
  readonly key: string;
  readonly parent: ParentUi | null;
  readonly errors: readonly string[];
}

export type LayoutNode = Tagged<'Layout'> &
  Shown & {
    readonly widget: LayoutWidget;
    readonly label: string | null;
    readonly children: readonly FormNode[];
  };

export type FieldNode = Tagged<'Field'> &
  Shown & {
    readonly widget: FieldWidget;
    readonly kind: ValueKind;
    readonly label: string;
    readonly help: string | null;
    /** JSON; `null` while unanswered. */
    readonly value: string | null;
    readonly options: readonly Option[];
    readonly readOnly: boolean;
  };

export type RepeatNode = Tagged<'Repeat'> &
  Shown & {
    readonly widget: RepeatWidget;
    readonly label: string | null;
    readonly rows: readonly Row[];
    readonly canAdd: boolean;
  };

export type VariantNode = Tagged<'Variant'> &
  Shown & {
    readonly widget: VariantWidget;
    readonly label: string | null;
    /** Each case's value is its tag, plain. */
    readonly cases: readonly Option[];
    readonly active: string | null;
    readonly body: FormNode | null;
  };

/** A dynamic ref: the host runs the form it names. */
type MountNode = Tagged<'Mount'> &
  Shown & {
    readonly label: string | null;
    readonly form: unknown;
  };

export type FormNode = LayoutNode | FieldNode | RepeatNode | VariantNode | MountNode;

/** What the frontend sends, by the key of the node it acts on. */
export type FormEvent =
  | Tagged<'Set', { key: string; value: string }>
  | Tagged<'Search', { key: string; text: string }>
  | Tagged<'AddRow', { key: string }>
  | Tagged<'RemoveRow', { key: string; row: string }>
  | Tagged<'Submit'>;

/** Sends an event to the form. */
export type Send = (event: FormEvent) => void;

/**
 * `node` and every node it shows, a node before those under it: its layout's children, its
 * repeat's rows' nodes and its variant's active case, as `shown` in `forms/tree.ista` walks them.
 */
export function nodesOf(node: FormNode): readonly FormNode[] {
  switch (node._type) {
    case 'Layout':
      return [node, ...node.children.flatMap(nodesOf)];
    case 'Repeat':
      return [node, ...node.rows.flatMap((row) => nodesOf(row.node))];
    case 'Variant':
      return [node, ...(node.body === null ? [] : nodesOf(node.body))];
    default:
      return [node];
  }
}

/** Whether `node`, or any node it shows, shows errors. */
export function showsErrors(node: FormNode): boolean {
  return nodesOf(node).some((each) => each.errors.length > 0);
}

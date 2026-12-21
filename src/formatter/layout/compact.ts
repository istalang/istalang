/**
 * Compressed forms: a construct that may stand on one line, through `{ … }` with `,` or `;`, or a
 * body on its header's line, stands there only when its whole line keeps within the compact
 * width, two thirds of the width; anything else breaks only past the width.
 *
 * Prettier's printer measures every group against one width, so a compressed form is a group
 * marked here (`compactGroup`), and `withCompactWidths` gives each its narrower limit before the
 * doc is printed: its flat form ends in a reserve of placeholder characters, as many as the two
 * widths differ by, so it fits only where its line keeps within the compact width; the printed
 * text then drops them (`withoutPlaceholders`). The placeholder is a character the source doesn't
 * hold, so dropping it removes nothing written.
 *
 * A line holds one reserve: a compressed form inside another reserves only while the outer one is
 * broken, since one standing flat inside a flat one shares its line, which the outer reserve
 * already keeps short. Text after a flat compressed form on its line sees the reserve too, so a
 * line holding one keeps within the compact width to its end.
 */

import { builders } from 'prettier/doc';

const { fill, group, hardlineWithoutBreakParent, ifBreak, indent } = builders;

type Doc = builders.Doc;

const compactGroups = new WeakSet<builders.Group>();

/** `contents` as a group that stands flat only within the compact width. */
export function compactGroup(contents: Doc): Doc {
  const made = group(contents);
  compactGroups.add(made);
  return made;
}

const compactFills = new WeakSet<builders.Fill>();

/**
 * `parts`, contents and separators in turn, filling lines that each keep within the compact width:
 * what shares a line through a fill is a compressed form too, as a broken import's names are.
 */
export function compactFill(parts: readonly Doc[]): Doc {
  const made = fill([...parts]);
  compactFills.add(made);
  return made;
}

/**
 * The group `doc` made a compressed form, when it is one (a list's brackets may make an empty
 * list a plain string instead).
 */
export function asCompact(doc: Doc): Doc {
  if (isGroup(doc)) {
    compactGroups.add(doc);
  }
  return doc;
}

/** What a form in braces or indented below its header is made of (`bracedOrIndented`). */
export interface BracedOrIndented {
  /** What stands before either form, on its line. */
  readonly before: builders.Doc;
  /** The form on one line, braces and all. */
  readonly braced: builders.Doc;
  /** What ends the line the indented form's rows stand below. */
  readonly header: builders.Doc;
  /** The indented form's rows, `newline` between two. */
  readonly rows: (newline: builders.Doc) => builders.Doc;
}

/**
 * `before` and the braced form when its line fits the compact width, else `header` with the rows
 * indented below it: a declaration's members, a struct value's fields.
 */
export function bracedOrIndented({ before, braced, header, rows }: BracedOrIndented): Doc {
  // Line breaks only the indented form prints, which mustn't break the group as a hard line would.
  const newline = hardlineWithoutBreakParent;
  return compactGroup([before, ifBreak([header, indent([newline, rows(newline)])], braced)]);
}

/** The private-use characters a placeholder is taken from, the first the source doesn't hold. */
const firstPrivateUse = 0xe0_00;
const lastPrivateUse = 0xf8_ff;

/** Any of the private-use characters placeholders and marks are taken from: never code. */
export const privateUse = new RegExp(
  `[${String.fromCodePoint(firstPrivateUse)}-${String.fromCodePoint(lastPrivateUse)}]`,
  'gu',
);

/** A character `text` doesn't hold, to reserve width with. */
export function placeholderFor(text: string): string {
  const [placeholder = ''] = placeholdersFor(text, 1);
  return placeholder;
}

/**
 * `count` private-use characters `text` doesn't hold, the first in order: what the formatter
 * marks its output with and then drops, removing nothing written.
 */
export function placeholdersFor(text: string, count: number): readonly string[] {
  const found: string[] = [];
  for (let code = firstPrivateUse; code <= lastPrivateUse && found.length < count; code += 1) {
    const candidate = String.fromCodePoint(code);
    if (!text.includes(candidate)) {
      found.push(candidate);
    }
  }
  if (found.length < count) {
    throw new Error('The source holds too many private-use characters to mark the printed text.');
  }
  return found;
}

/** `printed` without the reserves `withCompactWidths` added. */
export function withoutPlaceholders(printed: string, placeholder: string): string {
  return printed.replaceAll(placeholder, '');
}

/** `root` with each compressed form's flat contents ending in `reserve` (banner). */
export function withCompactWidths(root: Doc, reserve: string): Doc {
  const mapped = new Map<symbol | undefined, Map<Doc, Doc>>();
  const walk = (node: Doc, enclosing: symbol | undefined): Doc => {
    if (typeof node === 'string') {
      return node;
    }
    let ofEnclosing = mapped.get(enclosing);
    if (ofEnclosing === undefined) {
      ofEnclosing = new Map();
      mapped.set(enclosing, ofEnclosing);
    }
    const known = ofEnclosing.get(node);
    if (known !== undefined) {
      return known;
    }
    const result = mapNode(node, enclosing, walk, reserve);
    ofEnclosing.set(node, result);
    return result;
  };
  return walk(root, undefined);
}

type Walk = (node: Doc, enclosing: symbol | undefined) => Doc;

function mapNode(node: Doc, enclosing: symbol | undefined, walk: Walk, reserve: string): Doc {
  if (Array.isArray(node)) {
    return node.map((part) => walk(part, enclosing));
  }
  if (typeof node === 'string') {
    return node;
  }
  switch (node.type) {
    case 'group':
      return compactGroups.has(node)
        ? reserving(node, enclosing, walk, reserve)
        : { ...node, contents: walk(node.contents, enclosing), ...statesOf(node, enclosing, walk) };
    case 'fill': {
      const parts = node.parts.map((part) => walk(part, enclosing));
      return {
        ...node,
        parts: compactFills.has(node) ? lineReserves(parts, enclosing, reserve) : parts,
      };
    }
    case 'if-break':
      return {
        ...node,
        breakContents: walk(node.breakContents, enclosing),
        flatContents: walk(node.flatContents, enclosing),
      };
    // The formatter builds no `indent-if-break`, which Prettier's types give no contents.
    case 'indent':
    case 'align':
    case 'line-suffix':
    case 'label':
      return { ...node, contents: walk(node.contents, enclosing) };
    default:
      return node;
  }
}

/** A conditional group's states walked; nothing for any other group, which has none. */
function statesOf(
  node: builders.Group,
  enclosing: symbol | undefined,
  walk: Walk,
): Partial<builders.Group> {
  // Prettier's types give every group its states; only a conditional group has them.
  const states: readonly Doc[] | undefined = node.expandedStates;
  return states === undefined
    ? {}
    : { expandedStates: states.map((state) => walk(state, enclosing)) };
}

/** A compressed form whose flat contents end in `reserve`, unless one around it stands flat. */
function reserving(
  node: builders.Group,
  enclosing: symbol | undefined,
  walk: Walk,
  reserve: string,
): Doc {
  const id = node.id ?? Symbol('compact');
  const whileOuterBroken =
    enclosing === undefined ? reserve : ifBreak(reserve, '', { groupId: enclosing });
  return { ...node, id, contents: [walk(node.contents, id), ifBreak('', whileOuterBroken)] };
}

/**
 * A compact fill's `parts` with each line it fills reserving: its first, unless a compressed form
 * around it stands flat, as `reserving` decides, and each one a separator opens by breaking.
 */
function lineReserves(
  parts: readonly Doc[],
  enclosing: symbol | undefined,
  reserve: string,
): Doc[] {
  const first = enclosing === undefined ? reserve : ifBreak(reserve, '', { groupId: enclosing });
  return parts.map((part, index) => {
    if (index === 0) {
      return [first, part];
    }
    // A fill's parts are its contents and its separators in turn; a separator printed broken
    // starts a line, so it reserves.
    return index % 2 === 1 ? [part, ifBreak(reserve, '')] : part;
  });
}

function isGroup(node: Doc): node is builders.Group {
  return typeof node === 'object' && !Array.isArray(node) && node.type === 'group';
}

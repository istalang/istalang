/**
 * A kit schema's help (schema.ts `ComponentDoc`, ista-types.ts `TypeDoc`, an extern's `doc`) as the
 * `#` comments the generator writes right above a declaration, which is what the LSP shows for it
 * (src/editor/language-service/reading/documentation.ts): the block's lines, each without its `#`
 * and one space, joined as Markdown.
 *
 * - **The constructor carries the whole help**, since it is what an app calls: what the component
 *   shows, then where it is used, how it behaves and any notes, each a paragraph, then each prop
 *   with its default as a call leaves it out (`key = default`, or `key` alone where a call must
 *   give it), so a default is never written by hand; its type is the signature's, which the hover
 *   shows above the help. The struct carries the summary, each field its prop's line.
 * - **A Markdown subset:** paragraphs, `- ` list items and `` `…` `` code spans, inline emphasis
 *   left as written. Anything else (a numbered or nested list, a heading, a fence) is refused, since
 *   reflowing it would break it silently.
 * - **Wrapped at the formatter's width**, a word never split, nor a code span (a `` `…` `` stays
 *   on one line, so an editor never shows one broken); a list item's later lines are indented under
 *   its text, as Markdown continues an item.
 */

import type { ComponentDoc } from '../schema.ts';

/** Where a generated comment's line ends at the latest, as the formatter lays out code. */
const WIDTH = 100;

/** A constructor's parameter as the generator writes it: its name, its type, its default if any. */
export interface Param {
  readonly key: string;
  readonly type: string;
  readonly fallback?: string;
}

/** A word: a run of anything but spaces, a code span (which may hold spaces) kept whole in it. */
const WORD = /(?:`[^`]*`|\S)+/gu;

/** A blank line, which parts Markdown paragraphs. */
const PARAGRAPH_BREAK = /\n\s*\n/u;

/** A line break before a list item, which starts a block of its own. */
const ITEM_BREAK = /\n(?=- )/u;

/** A line opening a Markdown block the subset leaves out: a numbered or nested list item, a
 * heading, a fence, a quote. */
const UNSUPPORTED =
  /^(?:[ \t]*\d+[.)][ \t]|[ \t]+[-*+][ \t]|[ \t]*#|[ \t]*```|[ \t]*>|[*+][ \t])/mu;

/** `text`'s words, a code span kept whole as one. */
const wordsOf = (text: string) => text.match(WORD) ?? [];

/** `text` filled into lines at most `width` long, the first after `first`, the rest after `rest`. */
function filled(text: string, width: number, first: string, rest: string): string[] {
  const lines: string[] = [];
  let line = first;
  for (const word of wordsOf(text)) {
    const lead = lines.length === 0 ? first : rest;
    if (line !== lead && line.length + 1 + word.length > width) {
      lines.push(line);
      line = `${rest}${word}`;
    } else {
      line = line === lead ? `${line}${word}` : `${line} ${word}`;
    }
  }
  return [...lines, line];
}

/** One Markdown block (a paragraph, or a list item `- …`) as comment lines indented by `indent`. */
function blockLines(block: string, indent: string): string[] {
  const width = WIDTH - indent.length - '# '.length;
  const item = block.startsWith('- ');
  const lines = item
    ? filled(block.slice(2), width, '- ', '  ')
    : filled(block.replaceAll('\n', ' '), width, '', '');
  return lines.map((line) => `${indent}# ${line}`);
}

/**
 * `markdown` as `#` comment lines indented by `indent`: paragraphs, parted by a blank line, kept
 * apart by an empty `#`; a list's items, each on a line of its own, kept together.
 */
export function commented(markdown: string, indent = ''): string {
  const unsupported = UNSUPPORTED.exec(markdown);
  if (unsupported !== null) {
    throw new Error(`help holds Markdown the comments can't lay out: ${unsupported[0].trim()}`);
  }
  return markdown
    .split(PARAGRAPH_BREAK)
    .map((paragraph) =>
      paragraph
        .split(ITEM_BREAK)
        .flatMap((block) => blockLines(block.trim(), indent))
        .join('\n'),
    )
    .join(`\n${indent}#\n`);
}

/** A parameter as an app's call writes it: `key: Type`, with ` = default` where it has one. */
export const spelled = ({ key, type, fallback }: Param) =>
  fallback === undefined ? `${key}: ${type}` : `${key}: ${type} = ${fallback}`;

/** A prop as its help lists it: its key, and ` = default` where a call may leave it out. */
const listed = ({ key, fallback }: Param) =>
  fallback === undefined ? key : `${key} = ${fallback}`;

/** A component's whole help, its props listed in its constructor's `params` order. */
export function constructorHelp(doc: ComponentDoc, params: readonly Param[]): string {
  const sections = [
    doc.shows,
    `**Use:** ${doc.use}`,
    `**Behaves:** ${doc.behaves}`,
    ...(doc.notes === undefined ? [] : [`**Notes:** ${doc.notes}`]),
    params.map((param) => `- \`${listed(param)}\` — ${doc.props[param.key]}`).join('\n'),
  ];
  return sections.join('\n\n');
}

/**
 * A documentation as a list shows it: its first sentence, and the rest. Whoever lists declarations, the
 * site or the skill, takes it from here, so both say the same of one.
 */

export interface Summarized {
  /** The first sentence, on one line; undefined where the documentation opens with none. */
  readonly summary: string | undefined;
  /** What follows it, as Markdown; the whole where there is no summary. */
  readonly details: string;
}

/** A first sentence, over as many lines as it takes. */
const firstSentence = /^[^\n]+?(?:\n[^\n]+?)*?\.(?=\s|$)/u;

/** `doc` as its summary and what follows it. */
export function summarized(doc: string | undefined): Summarized {
  const text = doc?.trim() ?? '';
  const [first] = firstSentence.exec(text) ?? [];
  return first === undefined
    ? { summary: undefined, details: text }
    : { summary: first.replaceAll(/\s+/gu, ' '), details: text.slice(first.length).trim() };
}

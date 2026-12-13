/**
 * Edits to a text by span: the one place that orders them and refuses overlapping ones, for an
 * Istalang source's text and for a file's alike (the rewrite scripts, the package manager's
 * manifest edits).
 *
 * Edits are ordered by where they start, an insertion before a replacement starting where it
 * does. Insertions at one offset keep the order they are given in, which their maker decides, as
 * when two nested rewrites close at one point. Two edits replacing text they share have no order
 * that means anything, so they are their maker's error and throw.
 *
 * An edit made in a text earlier edits made is rebased onto the text before them by mapping each
 * offset back through them, latest first; an offset inside inserted text maps to where it went in.
 */

import type { Span } from './span.ts';

/** Replaces the text under `span` with `text`; an empty span inserts. */
export interface Edit {
  readonly span: Span;
  readonly text: string;
}

/** The edit inserting `text` at `offset`. */
export function insertion(offset: number, text: string): Edit {
  return { span: { start: offset, end: offset }, text };
}

/** `edits` in text order; throws on two that overlap. */
export function inTextOrder(edits: readonly Edit[]): readonly Edit[] {
  const ordered = edits.toSorted(
    (first, second) => first.span.start - second.span.start || first.span.end - second.span.end,
  );
  for (const [index, edit] of ordered.entries()) {
    const previous = ordered[index - 1];
    if (previous !== undefined && overlap(previous, edit)) {
      const [first, second] = [previous.span, edit.span];
      throw new Error(
        `Edits overlap at ${first.start}–${first.end} and ${second.start}–${second.end}.`,
      );
    }
  }
  return ordered;
}

function overlap(first: Edit, second: Edit): boolean {
  return second.span.start < first.span.end;
}

/** `text` with `edits` made; throws on two that overlap. */
export function applyEdits(text: string, edits: readonly Edit[]): string {
  let result = '';
  let copied = 0;
  for (const { span, text: replacement } of inTextOrder(edits)) {
    result += text.slice(copied, span.start) + replacement;
    copied = span.end;
  }
  return result + text.slice(copied);
}

/** Where offset `offset` of the text `edits` made stood before them (the banner). */
function offsetBefore(offset: number, edits: readonly Edit[]): number {
  let delta = 0;
  for (const { span, text } of inTextOrder(edits)) {
    const made = span.start + delta;
    if (offset < made) {
      break;
    }
    if (offset < made + text.length) {
      return span.start;
    }
    delta += text.length - (span.end - span.start);
  }
  return offset - delta;
}

/** `edit`, made in the text `rounds` of edits made one after another, in the text before them all. */
export function editBefore(edit: Edit, rounds: readonly (readonly Edit[])[]): Edit {
  const back = (offset: number) =>
    rounds.reduceRight((inner, edits) => offsetBefore(inner, edits), offset);
  return { span: { start: back(edit.span.start), end: back(edit.span.end) }, text: edit.text };
}

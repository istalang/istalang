/**
 * Ordering anchored spans (positions.ts). They compare only within one segment, so each helper
 * here throws on spans of two.
 */

import { type AnchoredSpan, segmentOf } from './positions.ts';

/** The empty span where `span` starts. */
export function startOf(span: AnchoredSpan): AnchoredSpan {
  return { segment: span.segment, from: span.from, to: span.from };
}

/** The empty span where `span` ends. */
export function endOf(span: AnchoredSpan): AnchoredSpan {
  return { segment: span.segment, from: span.to, to: span.to };
}

/** Whether two spans start at one place: in one segment, at one offset. */
export function startTogether(first: AnchoredSpan, second: AnchoredSpan): boolean {
  return first.segment === second.segment && first.from === second.from;
}

/** Whether two spans cover one text: in one segment, from one offset to one. */
export function sameSpan(first: AnchoredSpan, second: AnchoredSpan): boolean {
  return startTogether(first, second) && first.to === second.to;
}

/** Whether `first` starts before `second` does; they must share a segment. */
export function precedes(first: AnchoredSpan, second: AnchoredSpan): boolean {
  segmentOf(first, second);
  return first.from < second.from;
}

/** Whether `inner` lies wholly within `outer`; never, for spans of different segments. */
export function encloses(outer: AnchoredSpan, inner: AnchoredSpan): boolean {
  return outer.segment === inner.segment && outer.from <= inner.from && inner.to <= outer.to;
}

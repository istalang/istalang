/**
 * Where nodes stand: spans anchored to the segment of text a node belongs to, and the text
 * positions a tree gives them (docs/work/done/m6-m7/incremental-checking.md, §2).
 *
 * A segment is a stretch of a module's text that an edit elsewhere leaves as it is: a top-level
 * item's or a trait member's header, the body of a top-level or trait-member function, or the
 * module's own, which holds its docstring. A node's span counts from its segment's start, which
 * only the tree knows, so a segment a later parse reuses keeps every span under it, and so does
 * everything keyed by those nodes.
 *
 * A segment has no name, yet a key the same in every run must tell two apart (the checker's stable
 * keys, B142): its spelling names it by its module, the segment holding it, and its own text, which
 * a reuse finds alike, so a reused segment and one parsed afresh spell alike
 * (parser/segment-texts.ts).
 *
 * An anchored span is not a text `Span`, so the compiler finds every place that needs a text
 * position; those convert through the tree (`spanIn`, and index.ts `extentIn`). Spans of
 * different segments never compare: their offsets count from different starts. The helpers here
 * that join or compare two spans therefore require one segment, and throw on two.
 */

import type { Diagnostic } from '../../../foundation/diagnostics/diagnostic.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { Span } from '../../../foundation/text/span.ts';

/** A segment of a module's text. The object is its identity; a tree gives its start. */
export interface Segment {
  /** What it holds: the module's own text, an item's or a member's header, or a body. */
  readonly kind: 'module' | 'header' | 'body';
  /** How a key names it, the same in every run and in a reuse; throws before its parse ended. */
  readonly spelling: () => string;
}

/** A half-open range [from, to) of UTF-16 offsets from the start of `segment`. */
export interface AnchoredSpan {
  readonly segment: Segment;
  readonly from: number;
  readonly to: number;
}

/** What gives segments their place in a text: the offset each starts at. */
export interface SegmentBases {
  readonly bases: ReadonlyMap<Segment, number>;
}

/** The text positions `span` covers in the text `tree` was parsed from. */
export function spanIn(tree: SegmentBases, span: AnchoredSpan): Span {
  const base = tree.bases.get(span.segment);
  if (base === undefined) {
    return unreachable('A span was read through a tree that does not hold its segment.');
  }
  return { start: base + span.from, end: base + span.to };
}

/**
 * `diagnostic` as it leaves its phase: pointing at text positions in `tree`'s text, and each
 * related location at positions in its own module's, which `treeOf` gives.
 */
export function diagnosticIn(tree: SegmentBases, diagnostic: Diagnostic<AnchoredSpan>): Diagnostic;
export function diagnosticIn<Module extends string>(
  tree: SegmentBases,
  diagnostic: Diagnostic<AnchoredSpan, Module>,
  treeOf: (module: Module) => SegmentBases,
): Diagnostic<Span, Module>;
export function diagnosticIn<Module extends string>(
  tree: SegmentBases,
  diagnostic: Diagnostic<AnchoredSpan, Module>,
  treeOf?: (module: Module) => SegmentBases,
): Diagnostic<Span, Module> {
  return {
    ...diagnostic,
    span: spanIn(tree, diagnostic.span),
    related: diagnostic.related.map((related) => {
      if (treeOf === undefined) {
        return unreachable('A related location left its phase with no tree to place it in.');
      }
      return { ...related, span: spanIn(treeOf(related.module), related.span) };
    }),
  };
}

/** From the start of `first` to the end of `last`, two spans of one segment. */
export function spanAcross(first: AnchoredSpan, last: AnchoredSpan): AnchoredSpan {
  return { segment: segmentOf(first, last), from: first.from, to: last.to };
}

/** The least span covering `first` and every one of `rest`, all of one segment. */
export function spanCovering(first: AnchoredSpan, ...rest: readonly AnchoredSpan[]): AnchoredSpan {
  return rest.reduce(
    (covering, span) => ({
      segment: segmentOf(covering, span),
      from: Math.min(covering.from, span.from),
      to: Math.max(covering.to, span.to),
    }),
    first,
  );
}

/** The segment two spans share; they must share one. */
export function segmentOf(first: AnchoredSpan, second: AnchoredSpan): Segment {
  if (first.segment !== second.segment) {
    return unreachable('Two spans of different segments were joined.');
  }
  return first.segment;
}

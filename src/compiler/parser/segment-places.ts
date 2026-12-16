/**
 * Where a parse stands among segments (syntax/tree/positions.ts): the segment spans are anchored
 * to, where each segment starts in the text, and where the item of a header segment starts, past
 * its annotations. Layout starts a header segment for each item of a module or a trait standing on
 * lines of its own; such an item's function body, or its members, take segments of their own, as
 * nothing nested in it does (parser.ts `inFunctionBody`).
 */

import type { Span } from '../../foundation/text/span.ts';
import type { AnchoredSpan, Segment, SegmentBases } from '../syntax/tree/positions.ts';

interface Place {
  readonly segment: Segment;
  readonly base: number;
  readonly itemStart: number | undefined;
}

export class SegmentPlaces implements SegmentBases {
  readonly #bases = new Map<Segment, number>();
  #place: Place = { segment: { kind: 'module' }, base: 0, itemStart: undefined };

  constructor() {
    this.#bases.set(this.#place.segment, 0);
  }

  /** Where each segment parsed starts in the text. */
  get bases(): ReadonlyMap<Segment, number> {
    return this.#bases;
  }

  /** `span`, text positions in the segment being parsed, anchored to that segment. */
  anchor({ start, end }: Span): AnchoredSpan {
    const { segment, base } = this.#place;
    // Before a header's first token is read, the end of the last one read lies in the segment
    // before; a position there, where an empty node is taken to stand, is the header's start.
    return { segment, from: Math.max(0, start - base), to: Math.max(0, end - base) };
  }

  /** Parses on in a new segment of `kind`, starting at `base`. */
  enter(kind: 'header' | 'body', base: number): void {
    const segment: Segment = { kind };
    this.#bases.set(segment, base);
    this.#place = { segment, base, itemStart: undefined };
  }

  /** Marks `start` as where the item of the header segment begun last starts. */
  markItemStart(start: number): void {
    this.#place = { ...this.#place, itemStart: start };
  }

  /**
   * Whether the item starting at `start` is the one the header segment being parsed was begun
   * for, whose body or members then take segments of their own, as nothing nested does.
   */
  isHeaderItem(start: number): boolean {
    const { segment, itemStart } = this.#place;
    return segment.kind === 'header' && start === itemStart;
  }

  /** Runs `parse`, then parses on in the segment, and for the item, current before it. */
  restoring<Result>(parse: () => Result): Result {
    const place = this.#place;
    const result = parse();
    this.#place = place;
    return result;
  }
}

/**
 * Where a parse stands among segments (syntax/tree/positions.ts): the segment spans are anchored
 * to, where each segment starts in the text, and where the item of a header segment starts, past
 * its annotations. Layout starts a header segment for each item of a module or a trait standing on
 * lines of its own; such an item's function body, or its members, take segments of their own, as
 * nothing nested in it does (parser.ts `inFunctionBody`).
 *
 * - **A segment's spelling** (syntax/tree/positions.ts) is derived once asked for, after the parse:
 *   the spelling of the segment holding it (the module's, a trait's header, a function's header)
 *   and a hash of its own text, from the start of its line to the furthest span anchored in it. A
 *   reuse keeps a header whose text is alike and a body only with its header (incremental/reuse.ts),
 *   so a reused segment spells as the fresh parse would. A body is its header's, which holds one.
 *   Rejected: the segment's start in the text, which an edit before it moves while a reuse keeps it.
 */

import { hashText } from '../../foundation/language/values/hashes.ts';
import { lineStartAt } from '../../foundation/text/line-map.ts';
import type { SourceText } from '../../foundation/text/source-text.ts';
import type { Span } from '../../foundation/text/span.ts';
import type { AnchoredSpan, Segment, SegmentBases } from '../syntax/tree/positions.ts';

interface Place {
  readonly segment: Segment;
  readonly base: number;
  readonly itemStart: number | undefined;
}

export class SegmentPlaces implements SegmentBases {
  readonly #source: SourceText;
  readonly #bases = new Map<Segment, number>();
  /** The furthest each segment's spans reach, from its start. */
  readonly #ends = new Map<Segment, number>();
  #place: Place;
  /** The segment holding those entered now: the module's, or the one a `restoring` began in. */
  #holder: Segment;

  constructor(source: SourceText) {
    this.#source = source;
    const segment: Segment = { kind: 'module', spelling: () => source.path };
    this.#bases.set(segment, 0);
    this.#place = { segment, base: 0, itemStart: undefined };
    this.#holder = segment;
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
    const to = Math.max(0, end - base);
    this.#ends.set(segment, Math.max(this.#ends.get(segment) ?? 0, to));
    return { segment, from: Math.max(0, start - base), to };
  }

  /** Parses on in a new segment of `kind`, starting at `base`, held by the holder now. */
  enter(kind: 'header' | 'body', base: number): void {
    const holder = this.#holder;
    let spelled: string | undefined;
    const segment: Segment = {
      kind,
      spelling: () => {
        spelled ??= this.#spelled(segment, holder);
        return spelled;
      },
    };
    this.#bases.set(segment, base);
    this.#place = { segment, base, itemStart: undefined };
  }

  /** `segment`'s spelling, held by `holder` (the banner). */
  #spelled(segment: Segment, holder: Segment): string {
    if (segment.kind === 'body') {
      return `${holder.spelling()}>`;
    }
    const base = this.#bases.get(segment) ?? 0;
    const { text } = this.#source;
    const own = text.slice(lineStartAt(text, base), base + (this.#ends.get(segment) ?? 0));
    return `${holder.spelling()}/${String(hashText(own))}`;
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

  /**
   * Runs `parse`, the segments it enters held by the one current now, then parses on in that
   * segment, and for the item, current before it.
   */
  restoring<Result>(parse: () => Result): Result {
    const place = this.#place;
    const holder = this.#holder;
    this.#holder = place.segment;
    const result = parse();
    this.#place = place;
    this.#holder = holder;
    return result;
  }
}

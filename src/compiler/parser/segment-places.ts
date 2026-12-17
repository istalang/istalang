/**
 * Where a parse stands among segments (syntax/tree/positions.ts): the segment spans are anchored
 * to, where each segment starts in the text, and where the item of a header segment starts, past
 * its annotations. Layout starts a header segment for each item of a module or a trait standing on
 * lines of its own; such an item's function body, or its members, take segments of their own, as
 * nothing nested in it does (parser.ts `inFunctionBody`).
 *
 * - **A segment's spelling** (syntax/tree/positions.ts) is given once the parse ended (`seal`),
 *   from the finished tree (segment-texts.ts `spellingsOf`), since a header's text is known only
 *   then: a segment holds that string alone, never the parse's state. `seal` refuses a segment it
 *   can't spell, at the parse that made it, so every segment of a tree is spelled and only a read
 *   during its own parse can find none.
 */

import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { Span } from '../../foundation/text/span.ts';
import type { AnchoredSpan, Segment, SegmentBases } from '../syntax/tree/positions.ts';

/** A segment's spelling, once its parse ended. */
interface Spelled {
  spelling?: string | undefined;
}

interface Place {
  readonly segment: Segment;
  readonly base: number;
  readonly itemStart: number | undefined;
}

export class SegmentPlaces implements SegmentBases {
  readonly #bases = new Map<Segment, number>();
  /** The spelling each segment entered awaits, until `seal`. */
  readonly #awaiting = new Map<Segment, Spelled>();
  #place: Place;

  /** Starts in the module's own segment, spelled `path`. */
  constructor(path: string) {
    const segment: Segment = { kind: 'module', spelling: path };
    this.#bases.set(segment, 0);
    this.#place = { segment, base: 0, itemStart: undefined };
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
    const spelled: Spelled = {};
    // A property, not a method: two parses of one text give segments equal as data.
    const segment: Segment = {
      kind,
      get spelling() {
        return (
          spelled.spelling ?? unreachable("A segment's spelling was read before its parse ended.")
        );
      },
    };
    this.#awaiting.set(segment, spelled);
    this.#bases.set(segment, base);
    this.#place = { segment, base, itemStart: undefined };
  }

  /** Gives each segment entered its spelling, once the parse ended; refuses one `spellings` lacks. */
  seal(spellings: ReadonlyMap<Segment, string>): void {
    for (const [segment, spelled] of this.#awaiting) {
      spelled.spelling =
        spellings.get(segment) ??
        unreachable(`A ${segment.kind} segment holds no node its tree's lists or bodies reach.`);
    }
    this.#awaiting.clear();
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

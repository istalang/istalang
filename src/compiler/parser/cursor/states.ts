/**
 * What a cursor keeps of its state: the mark speculation returns to, and the next token as last
 * read. The grammar looks at one token many times before it moves on, and working out each time
 * what it reads as there was over a quarter of what parsing takes past the scan.
 */

import type { Token } from '../../syntax/tokens/index.ts';
import type { Region } from './regions.ts';
import type { CursorToken } from './tokens.ts';

/** A state of a cursor speculation may return to, in the region it was recorded in. */
export interface CursorMark {
  readonly goalMark: number | undefined;
  readonly index: number;
  readonly remainder: Token | undefined;
  readonly regionStart: number;
  readonly blockEnd: number | undefined;
}

/** The next token as last read, kept with all that decides it. */
export class LastReading {
  #index = -1;
  #region: Region | undefined;
  /** The region's start then, which crossing a line break moves. */
  #regionStart = 0;
  #remainder: Token | undefined;
  #reading: CursorToken | undefined;
  readonly #read: (index: number) => CursorToken;

  /** Of what `read` gives, in the cursor's region as it stands. */
  constructor(read: (index: number) => CursorToken) {
    this.#read = read;
  }

  /** The reading at `index` in `region`, the cursor's, `remainder` left of the token there. */
  at(index: number, region: Region, remainder: Token | undefined): CursorToken {
    if (
      this.#reading === undefined ||
      this.#index !== index ||
      this.#region !== region ||
      this.#regionStart !== region.start ||
      this.#remainder !== remainder
    ) {
      this.#reading = this.#read(index);
      this.#index = index;
      this.#region = region;
      this.#regionStart = region.start;
      this.#remainder = remainder;
    }
    return this.#reading;
  }
}

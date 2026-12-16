/**
 * A spelling of a graph of parts as a table of its distinct parts' spellings, each spelled once
 * with the parts it holds by their numbers (`^i`), numbered as first spelled; each spelling in the
 * table is prefixed by its length, so the table reads back whole. A part is numbered by its
 * spelling, so equal tables are equal spellings, and a part reached twice, by one object or two, is
 * spelled once: spelling a part whole wherever it is reached grows with the paths to it, doubling
 * with each level that holds it twice.
 *
 * Rejected: numbering spellings once for the process, which keeps every spelling a long session
 * ever made; held weakly, it numbers one spelling anew once nothing holds it, while texts built from
 * the old number are still kept.
 */

import { FirstMetNumbering } from './first-met.ts';
import { memo } from './memo/index.ts';

/** How a part is spelled, each part it holds by `refOf`'s text. */
export type PartSpelling<Part> = (part: Part, refOf: (part: Part) => string) => string;

/** The distinct parts of one graph, spelled once each (the banner). */
export class SpelledParts<Part> {
  readonly #numbers = new FirstMetNumbering<string>();
  readonly #refs = new Map<Part, string>();
  readonly #spell: PartSpelling<Part>;

  constructor(spell: PartSpelling<Part>) {
    this.#spell = spell;
  }

  /** `part`'s reference, `^i`, spelling it first when this object was not spelled yet. */
  readonly refOf = (part: Part): string =>
    memo(this.#refs, part, () => `^${this.#numbers.numberOf(this.#spell(part, this.refOf))}`);

  /** Every distinct part's spelling, in number order. */
  table(): string {
    return Array.from({ length: this.#numbers.count }, (_, number) => {
      const text = this.#numbers.keyOf(number);
      return `${text.length}:${text}`;
    }).join('');
  }
}

/**
 * `root`'s graph spelled whole: its table of parts and the root's reference after it, which names
 * the root even where it spells like one of its parts. For many roots, spell through one
 * `SpelledParts` and name each.
 */
export function spelledWhole<Part>(spell: PartSpelling<Part>, root: Part): string {
  const parts = new SpelledParts(spell);
  const ref = parts.refOf(root);
  return `${parts.table()}${ref}`;
}

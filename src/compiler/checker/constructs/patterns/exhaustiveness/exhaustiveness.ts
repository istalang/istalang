/**
 * Which values a `match` leaves unhandled, and which of its cases can never run (§11.3, §11.1): the
 * usefulness algorithm over pattern matrices (Maranget, "Warnings for pattern matching", 2007).
 *
 * - Patterns are reduced to shapes first (shape-forms.ts, shapes.ts): a constructor with its
 *   arguments, or anything. That keeps this module free of syntax and of the checker, so it is tested on its own
 *   against brute-force enumeration.
 * - A type's constructors come from `Signature`: every variant of an enum, `true` and `false`, the
 *   one shape of a tuple or struct. A type with no finite set of constructors, such as `Int` or
 *   `String`, is covered only by a pattern that takes anything, whatever literals the cases list.
 * - An or-pattern is its alternatives, each a row of its own wherever it stands.
 * - An array's constructors are its lengths, which are endless, so from a length no pattern can
 *   tell apart from longer ones on, they are one constructor (the Rust compiler's way,
 *   prepared-rows.ts `preparedRows`). Its arguments are a long array's first items, as many as the
 *   longest prefix, then its last ones, as many as the longest suffix, with nothing between that a
 *   pattern names. A pattern with a rest is then every length from its fixed count up, one
 *   alternative each.
 * - Missing values are reported as a few witnesses, not all of them: enough to say what to add.
 * - A case is reached as its shape with every guard in it taking anything, and covers what it takes
 *   with none (`preparedRows`); a guard written after its pattern makes it cover nothing.
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import { preparedRows } from './prepared-rows.ts';
import {
  type AnyShape,
  anyShape,
  type ConstructorShape,
  isNothing,
  type LaidOutShape,
  nothingShape,
  type Shape,
  type WitnessShape,
} from './shape-forms.ts';
import {
  type ConstructorKey,
  type ConstructorOf,
  lengthKey,
  type Signature,
  sameConstructorKey,
} from './shape-keys.ts';

/** How many witnesses of missing values are reported at most. */
const witnessLimit = 3;

/** What analyzing a `match` found. */
export interface Analysis {
  /** Shapes of values no case matches; empty when the cases are exhaustive. */
  readonly missing: readonly WitnessShape[];
  /** The indexes of the cases no value can reach, given the unguarded cases before them. */
  readonly unreachable: readonly number[];
  /** The indexes of the cases only values outside the type would reach (`analyze`'s `outside`). */
  readonly ruledOut: readonly number[];
}

/** One case: its pattern's shape, and whether a guard after it may refuse any value (`if`). */
export interface CaseShape {
  readonly shape: Shape;
  readonly guarded: boolean;
}

/**
 * Analyzes the cases of a `match` on a value of `type`, in order. `outside`, given the length from
 * which arrays are one constructor, shapes the values the type's layout holds and the type doesn't,
 * which cover before any case: none is asked for, and a case only they reach is ruled out.
 */
export function analyze<T>(
  signature: Signature<T>,
  type: T,
  cases: readonly CaseShape[],
  outside: (longer: number) => Shape,
): Analysis {
  const rows = preparedRows(cases.map(({ shape }) => shape));
  const { longer } = rows;
  const matrix = new Matrix(signature, longer);
  const unreached: number[] = [];
  const ruledOut: number[] = [];
  const excluded = outside(longer);
  const covering: (readonly LaidOutShape[])[] = isNothing(excluded)
    ? []
    : [[rows.outside(excluded)]];
  const written: (readonly LaidOutShape[])[] = [];
  for (const [index, matchCase] of cases.entries()) {
    const reaching = rows.reaching(matchCase.shape);
    if (!matrix.useful(covering, [reaching], [type])) {
      (matrix.useful(written, [reaching], [type]) ? ruledOut : unreached).push(index);
    }
    const taken = takenRows(rows, [matchCase]);
    covering.push(...taken);
    written.push(...taken);
  }
  const missing = matrix.missing(covering, [type]).flatMap(([shape]) => shape ?? []);
  return { missing, unreachable: unreached, ruledOut };
}

/**
 * Whether a value of each of `probes` on a value of `type` still reaches past `cases`, those of them
 * without a guard covering: one matrix of the cases' rows, asked once per probe. It is `analyze`'s
 * "no value reaches" of a case after them, which asks the written rows alone, a subset of those
 * with the outside values, so the outside values never change it.
 */
export function reachingPast<T>(
  signature: Signature<T>,
  type: T,
  cases: readonly CaseShape[],
  probes: readonly Shape[],
): readonly boolean[] {
  const rows = preparedRows([...cases.map(({ shape }) => shape), ...probes]);
  const matrix = new Matrix(signature, rows.longer);
  const written = takenRows(rows, cases);
  return probes.map((probe) => matrix.useful(written, [rows.reaching(probe)], [type]));
}

/** The rows `cases` cover: each one's shape, but a guarded one's, which may cover nothing. */
function takenRows(
  rows: ReturnType<typeof preparedRows>,
  cases: readonly CaseShape[],
): (readonly LaidOutShape[])[] {
  return cases.flatMap(({ shape, guarded }) => {
    const taken = guarded ? nothingShape : rows.covering(shape);
    return isNothing(taken) ? [] : [[taken]];
  });
}

/** A non-empty row whose first shape is already split across any leading `or` alternatives. */
interface SpecializedRow {
  readonly head: AnyShape | ConstructorShape<LaidOutShape, ConstructorKey>;
  readonly rest: readonly LaidOutShape[];
}

/** The algorithm, over rows of shapes, one column per value still to match. */
class Matrix<T> {
  readonly #signature: Signature<T>;
  /** The length from which arrays are one constructor (`prepareRow`). */
  readonly #longer: number;
  /** Each type's constructors, read once per matrix: every row and probe asks again. */
  readonly #constructorsOf = new Map<T, readonly ConstructorOf<T, ConstructorKey>[] | undefined>();

  constructor(signature: Signature<T>, longer: number) {
    this.#signature = signature;
    this.#longer = longer;
  }

  /** Whether some value matching `vector` matches no row of `written`. */
  useful(
    written: readonly (readonly LaidOutShape[])[],
    vector: readonly LaidOutShape[],
    types: readonly T[],
  ): boolean {
    return this.#uncovered(written, vector, types);
  }

  /** Up to `witnessLimit` examples in specialization order, rebuilding their constructors eagerly. */
  missing(written: readonly (readonly LaidOutShape[])[], types: readonly T[]) {
    const found: WitnessShape[][] = [];
    this.#uncovered(
      written,
      types.map(() => anyShape),
      types,
      found,
    );
    return found;
  }

  /** Searches for an uncovered row. With an output list, saves the examples that prove it. */
  #uncovered(
    written: readonly (readonly LaidOutShape[])[],
    vector: readonly LaidOutShape[],
    types: readonly T[],
    witnesses?: WitnessShape[][],
  ): boolean {
    const [head, ...rest] = vector;
    const [type, ...restTypes] = types;
    if (head === undefined || type === undefined) {
      if (written.length > 0) {
        return false;
      }
      witnesses?.push([]);
      return true;
    }
    if (head.kind === 'or') {
      return head.alternatives.some((alternative) =>
        this.#uncovered(written, [alternative, ...rest], types, witnesses),
      );
    }
    const rows = withAlternatives(written);
    const options =
      head.kind === 'constructor'
        ? [this.#constructorOf(type, head.key, head.arguments.length)]
        : this.#completeSignature(rows, type);
    if (options === undefined) {
      return collectUncovered(
        witnesses,
        (below) => this.#uncovered(defaultRows(rows), rest, restTypes, below),
        (below) => {
          const unlisted = this.#unlistedConstructor(rows, type);
          return below.map((parts) => [unlisted, ...parts]);
        },
      );
    }
    let found = false;
    for (const option of options) {
      const items =
        head.kind === 'constructor' ? head.arguments : option.arguments.map(() => anyShape);
      const arity = items.length;
      const hit = collectUncovered(
        witnesses,
        (below) =>
          this.#uncovered(
            specialize(rows, option.key, arity),
            [...items, ...rest],
            [...option.arguments, ...restTypes],
            below,
          ),
        (below) =>
          below.map((parts) => [
            { kind: 'constructor', key: option.key, arguments: parts.slice(0, arity) },
            ...parts.slice(arity),
          ]),
      );
      found ||= hit;
      if (hit && (witnesses === undefined || witnesses.length === witnessLimit)) {
        return true;
      }
    }
    return found;
  }

  /**
   * The constructors of `type` when the rows' first column lists every one of them, so each must
   * be looked at; undefined when some value of `type` is left to the rows taking anything.
   */
  #completeSignature(
    rows: readonly SpecializedRow[],
    type: T,
  ): readonly ConstructorOf<T, ConstructorKey>[] | undefined {
    const all = this.#constructors(type);
    if (all === undefined) {
      return undefined;
    }
    return all.length > 0 && all.every(({ key }) => rowsMention(rows, key)) ? all : undefined;
  }

  /**
   * A shape of a value of `type` that no row lists by its constructor: of an open type, one other
   * than those the rows name, if they name any.
   */
  #unlistedConstructor(rows: readonly SpecializedRow[], type: T): WitnessShape {
    const all = this.#constructors(type);
    if (all === undefined) {
      const listed = rows.flatMap(({ head }) => (head.kind === 'constructor' ? [head.key] : []));
      return listed.length === 0 ? anyShape : { kind: 'other', listed };
    }
    const unlisted = all.find(({ key }) => !rowsMention(rows, key));
    return unlisted === undefined || !all.some(({ key }) => rowsMention(rows, key))
      ? anyShape
      : {
          kind: 'constructor',
          key: unlisted.key,
          arguments: unlisted.arguments.map(() => anyShape),
        };
  }

  /**
   * The constructor `key` of `type`; for a type with no finite signature, one of `arity` unknowns.
   */
  #constructorOf(type: T, key: ConstructorKey, arity: number): ConstructorOf<T, ConstructorKey> {
    const found = this.#constructors(type)?.find((option) => sameConstructorKey(option.key, key));
    return found ?? { key, arguments: Array.from({ length: arity }, () => type) };
  }

  /**
   * The constructors of `type`: an array's are its lengths, up to the ones no pattern tells apart.
   */
  #constructors(type: T): readonly ConstructorOf<T, ConstructorKey>[] | undefined {
    return memo(this.#constructorsOf, type, () => this.#signed(type));
  }

  /** `#constructors`, read from the signature. */
  #signed(type: T): readonly ConstructorOf<T, ConstructorKey>[] | undefined {
    const signed = this.#signature(type);
    if (signed === undefined || !('items' in signed)) {
      return signed;
    }
    const lengths = Array.from({ length: this.#longer }, (_, length) => ({
      key: lengthKey(length),
      arguments: Array.from({ length }, () => signed.items),
    }));
    const longer = Array.from({ length: this.#longer }, () => signed.items);
    return [...lengths, { key: lengthKey(this.#longer, true), arguments: longer }];
  }
}

/** Only a witness query materializes rows and reads the constructors that explain them. */
function collectUncovered(
  witnesses: WitnessShape[][] | undefined,
  search: (below?: WitnessShape[][]) => boolean,
  rebuild: (below: WitnessShape[][]) => WitnessShape[][],
): boolean {
  if (witnesses === undefined) {
    return search();
  }
  const below: WitnessShape[][] = [];
  if (!search(below)) {
    return false;
  }
  witnesses.push(...rebuild(below).slice(0, witnessLimit - witnesses.length));
  return true;
}

/** `rows` with each row whose first shape is an or-pattern made one row per alternative. */
function withAlternatives(rows: readonly (readonly LaidOutShape[])[]): readonly SpecializedRow[] {
  return rows.flatMap(([head, ...rest]): readonly SpecializedRow[] => {
    if (head === undefined) {
      return [];
    }
    if (head.kind === 'or') {
      return withAlternatives(head.alternatives.map((alternative) => [alternative, ...rest]));
    }
    return [{ head, rest }];
  });
}

/** The rows matching a value built by the constructor `key` of `arity`, its arguments laid out. */
function specialize(
  rows: readonly SpecializedRow[],
  key: ConstructorKey,
  arity: number,
): readonly (readonly LaidOutShape[])[] {
  return rows.flatMap(({ head, rest }) => {
    if (head.kind === 'any') {
      return [[...Array.from({ length: arity }, () => anyShape), ...rest]];
    }
    return sameConstructorKey(head.key, key) ? [[...head.arguments, ...rest]] : [];
  });
}

/** The rows whose first column takes anything, without that column. */
function defaultRows(rows: readonly SpecializedRow[]): readonly (readonly LaidOutShape[])[] {
  return rows.flatMap(({ head, rest }) => (head.kind === 'any' ? [rest] : []));
}

function rowsMention(rows: readonly SpecializedRow[], key: ConstructorKey): boolean {
  return rows.some(({ head }) => head.kind === 'constructor' && sameConstructorKey(head.key, key));
}

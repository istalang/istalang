/**
 * Equivalence sets (docs/work/language-coverage/design.md §4): programs the spec says mean the same
 * thing must type and evaluate the same. Two spellings of one meaning getting different verdicts or
 * results is the commonest class of escape (research/bug-history.md, P4), and a set needs no oracle
 * beyond itself and the spec's one value.
 *
 * - A run set's members are expressions of one type giving one value; each runs as a case does.
 * - A checked set's members are modules reporting the same errors, in order: one rule broken
 *   through each spelling.
 */

import type { GeneratedCheck, GeneratedRun } from './generated.ts';

/** Expressions of `type` meaning the same, each giving `outcome`. */
export interface RunEquivalence {
  readonly name: string;
  readonly type: string;
  readonly outcome: string;
  /** Each spelling, by a name of its own. */
  readonly members: Readonly<Record<string, string>>;
  readonly declarations?: readonly string[];
}

/** Modules breaking one rule, each a spelling of it, reporting `codes`. */
export interface CheckedEquivalence {
  readonly name: string;
  readonly codes: readonly number[];
  /** Each spelling's lines, after `declarations`. */
  readonly members: Readonly<Record<string, readonly string[]>>;
  readonly declarations?: readonly string[];
}

/** Every member of `sets`, a run named `<set> · <member>`. */
export function equivalenceRuns(sets: readonly RunEquivalence[]): readonly GeneratedRun[] {
  return sets.flatMap(({ name, type, outcome, members, declarations = [] }) =>
    Object.entries(members).map(
      ([member, value]): GeneratedRun => ({
        name: `${name} · ${member}`,
        declarations,
        body: [value],
        type,
        mark: 'ista',
        expected: { outcome },
      }),
    ),
  );
}

/** Every member of `sets`, a check named `<set> · <member>`. */
export function equivalenceChecks(sets: readonly CheckedEquivalence[]): readonly GeneratedCheck[] {
  return sets.flatMap(({ name, codes, members, declarations = [] }) =>
    Object.entries(members).map(
      ([member, lines]): GeneratedCheck => ({
        name: `${name} · ${member}`,
        text: [...declarations, ...lines, ''].join('\n'),
        codes,
      }),
    ),
  );
}

/**
 * Equivalence sets (docs/work/language-coverage/design.md §4): programs the spec says mean the same
 * thing must type and evaluate the same. Two spellings of one meaning getting different verdicts or
 * results is the commonest class of escape (research/bug-history.md, P4), and a set needs no oracle
 * beyond itself and the spec's one value.
 *
 * - A run set is a case spelled several ways (templates.ts): each member is a case, which the set
 *   holds as written (`asWritten`).
 * - A checked set's members are modules reporting the same errors, in order: one rule broken
 *   through each spelling.
 */

import { type GeneratedCheck, type GeneratedRun, runName } from './generated.ts';
import { asWritten, type Case, contextRuns } from './templates.ts';

/** A case spelled several ways: expressions of its type meaning the same, each giving its outcome. */
export interface RunEquivalence extends Omit<Case, 'value'> {
  /** Each spelling, by a name of its own. */
  readonly members: Readonly<Record<string, string>>;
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
  return sets.flatMap(({ members, ...set }) =>
    contextRuns(
      Object.entries(members).map(([member, value]) => ({ ...set, name: member, value })),
      [asWritten(set.name)],
    ),
  );
}

/** Every member of `sets`, a check named `<set> · <member>`. */
export function equivalenceChecks(sets: readonly CheckedEquivalence[]): readonly GeneratedCheck[] {
  return sets.flatMap(({ name, codes, members, declarations = [] }) =>
    Object.entries(members).map(
      ([member, lines]): GeneratedCheck => ({
        name: runName(name, member),
        text: [...declarations, ...lines, ''].join('\n'),
        codes,
      }),
    ),
  );
}

/**
 * Context templates (docs/work/language-coverage/design.md §4): every case, a typed expression with
 * the value the spec says it gives, put into every context it fits, where it must give that value
 * still. Bugs escape where features meet (research/bug-history.md), so a context is a feature a
 * value passes through: a generic body, a closure, a trailing lambda, a commit, a field default.
 *
 * - A case is one line, an expression of its written type reading only its own declarations, so a
 *   context may put it anywhere an expression of that type goes. A case's declarations are named
 *   for it, so cases share a module.
 * - A context names what it declares for a case after the case, and what it declares for all of
 *   them once, so any set of cases in one context is one module.
 * - A context a case can't go into says so (`fits`), as a `T?` taking an optional case, whose
 *   `none` it can't tell from its own.
 */

import type { GeneratedRun } from './generated.ts';

/** A typed expression, and its value as a run's outcome shows it (JSON text). */
export interface Case {
  readonly name: string;
  readonly type: string;
  readonly value: string;
  readonly outcome: string;
  readonly declarations?: readonly string[];
  /** Whether its type holds `none`. */
  readonly optional?: boolean;
}

/** A template with a hole an expression goes into. */
export interface Context {
  readonly name: string;
  /** What it declares for every case it holds. */
  readonly declarations?: readonly string[];
  readonly fits?: (each: Case) => boolean;
  /** For `each`, the body giving its value, and what that body needs declared, named for it. */
  readonly holding: (each: Case) => {
    readonly body: readonly string[];
    readonly declarations?: readonly string[];
  };
}

/** What a context declares for case `name` adds to its own name: the case's, capitalized. */
export function forCase(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Every case of `cases` in every context of `contexts` it fits, a run named `<context> · <case>`. */
export function contextRuns(
  cases: readonly Case[],
  contexts: readonly Context[],
): readonly GeneratedRun[] {
  return contexts.flatMap((context) =>
    cases
      .filter((each) => context.fits?.(each) ?? true)
      .map((each): GeneratedRun => {
        const { body, declarations = [] } = context.holding(each);
        return {
          name: `${context.name} · ${each.name}`,
          declarations: [
            ...(each.declarations ?? []),
            ...(context.declarations ?? []),
            ...declarations,
          ],
          body,
          type: each.type,
          mark: 'ista',
          expected: { outcome: each.outcome },
        };
      }),
  );
}

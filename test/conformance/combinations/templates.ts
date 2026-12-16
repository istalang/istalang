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
 * - Every value of the engine is `Typed`: a case adds its expression and outcome, a kind
 *   (holding.ts) how it is made and read back, and an equivalence set (equivalences.ts) is a case
 *   spelled several ways, each member a case its set holds as written (`asWritten`).
 */

import { type GeneratedRun, type Mark, type RunBody, runName } from './generated.ts';

/** What every value of the engine states of its type. */
export interface Typed {
  /** As source writes it. */
  readonly type: string;
  /** What its expression needs declared, one line each, a declaration's own lines indented. */
  readonly declarations?: readonly string[];
  /** Whether its type holds `none`. */
  readonly optional?: true;
}

/** A typed expression, and its value as a run's outcome shows it (JSON text). */
export interface Case extends Typed {
  readonly name: string;
  readonly value: string;
  readonly outcome: string;
}

/** A template with a hole an expression goes into. */
export interface Context {
  readonly name: string;
  /** What it declares for every case it holds. */
  readonly declarations?: readonly string[];
  /** Modules beside the run's for every case it holds, by import path. */
  readonly modules?: Readonly<Record<string, string>>;
  /** Whether a run in it is persisted, each segment run again from its last commit. */
  readonly persisted?: boolean;
  /** The code its run is (§9.1): ista unless it says. */
  readonly mark?: Mark;
  /** Whether its body leaves the function holding it (`return`), so it is no block of another's. */
  readonly leaves?: true;
  readonly fits?: (each: Case) => boolean;
  /** For `each`, the body giving its value, and what that body needs, named for it (`capitalized`). */
  readonly holding: (each: Case) => RunBody;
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
        const { body, declarations = [], modules = {} } = context.holding(each);
        return {
          name: runName(context.name, each.name),
          declarations: [
            ...(each.declarations ?? []),
            ...(context.declarations ?? []),
            ...declarations,
          ],
          modules: { ...context.modules, ...modules },
          body,
          type: each.type,
          mark: context.mark ?? 'ista',
          persisted: context.persisted ?? false,
          expected: { outcome: each.outcome },
        };
      }),
  );
}

/** The context named `name` holding a case as it is, its value the body: an equivalence set's. */
export function asWritten(name: string): Context {
  return { name, holding: ({ value }) => ({ body: [value] }) };
}

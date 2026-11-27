/**
 * A grammar-directed scan exposes its token prefix as lookahead. Selecting a regex replaces the
 * slash punctuator and any lookahead inside its body. Failed parser probes restore that choice.
 */

import type { Token } from './index.ts';

export interface SlashGoals {
  readonly tokens: readonly Token[];
  readonly read: (index: number) => Token;
  readonly hasChoice: (index: number, spacing?: 'glued') => boolean;
  readonly asRegex: (index: number, requireCloser: boolean) => boolean;
  readonly mark: () => number;
  readonly reset: (mark: number) => void;
}

/**
 * The grammar's lexical goal for one token list. An interpolation has a single-expression origin.
 */
export type ResolveSlashGoals = (goals: SlashGoals, valueOrigin?: number) => void;

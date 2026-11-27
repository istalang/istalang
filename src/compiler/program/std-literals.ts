/** Literal checks supplied by the host's std implementation. Regex grammar is checked for every
 * literal, even in unreachable code. Reused syntax retains its literal sites, while each
 * program supplies its own validator. */

import type { Diagnostic } from '../../foundation/diagnostics/diagnostic.ts';
import type { DecimalParts } from '../../foundation/language/values/decimal.ts';
import type { SyntaxTree } from '../syntax/tree/index.ts';
import { programDiagnostics } from './diagnostics.ts';

export interface StdLiterals {
  readonly decimalConstant: (
    coefficient: bigint,
    exponent: bigint,
  ) => ({ readonly kind: 'value' } & DecimalParts) | { readonly kind: 'outOfRange' };
  readonly checkRegex: (pattern: string) => string | undefined;
}

export function literalDiagnostics(tree: SyntaxTree, service: StdLiterals): readonly Diagnostic[] {
  return tree.regexes.flatMap((token) => {
    const problem = service.checkRegex(token.value);
    return problem === undefined ? [] : [programDiagnostics.invalidRegex(token.span, problem)];
  });
}

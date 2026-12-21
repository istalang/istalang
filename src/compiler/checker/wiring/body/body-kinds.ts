/**
 * What a body is checked as, and what it must produce, if declared: a function's, async or not, or
 * a value of its own, such as a constant's or a function's parameter defaults, which can't return.
 * A value may be checked within a function, in its scope, of its kind, but never waiting, as
 * defaults are part of their function (§6.1); or within a context constant, as its initializer,
 * ista code outside any function (§7.1).
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { ContextConstantDeclaration } from '../../../syntax/declarations/index.ts';
import type { OwnScope } from '../../constructs/closures/function-scope.ts';
import type { ContextReading } from '../../contexts/body/context-records.ts';
import { type FunctionMarkLookup, markOfFunction } from '../../types/marks/function-marks.ts';
import { kindType, simpleMark } from '../../types/type/functions/code-marks.ts';
import type { Type } from '../../types/type/index.ts';

export type BodyKind =
  | {
      readonly kind: 'function';
      readonly declaration: FunctionDeclaration;
      readonly isAsync: boolean;
      readonly declaredResult: Type | undefined;
      /**
       * How it reads contexts (§6.1): as declared, in its provisional pass, which records what its
       * own and its callees' inferred contexts leave open; or solved.
       */
      readonly reading: ContextReading;
    }
  | {
      readonly kind: 'value';
      readonly declaredResult: Type | undefined;
      /** The function whose defaults it computes, or the context constant it initializes. */
      readonly within?: FunctionDeclaration | ContextConstantDeclaration | undefined;
      /** How it reads contexts, as a function's body does. */
      readonly reading: ContextReading;
    };

/**
 * The scope a body of `kind` is checked in: its function's, or a value's, outside any function,
 * of the kind of what it is within, simple where it is within nothing.
 */
export function ownScopeOf(lookup: FunctionMarkLookup, kind: BodyKind): OwnScope {
  if (kind.kind === 'function') {
    const { declaration, isAsync } = kind;
    return { function: declaration, isAsync, codeMark: markOfFunction(lookup, declaration) };
  }
  const { within } = kind;
  if (within?.kind === 'FunctionDeclaration') {
    return { function: within, isAsync: false, codeMark: markOfFunction(lookup, within) };
  }
  const codeMark = within === undefined ? simpleMark : kindType(lookup.typeRules, 'ista');
  return { function: undefined, isAsync: false, codeMark };
}

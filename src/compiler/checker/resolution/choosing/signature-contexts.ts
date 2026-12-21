/**
 * The context a function a call may choose takes (§6.1), as the body checking the call reads it
 * (docs/work/inferred-contexts/design.md, "One context, two readings"): a provisional pass reads it
 * as declared, a written clause or `inferred`, one still being solved; every other check reads it
 * solved. Binding, noting a call's candidates and filling the chosen one's context each read it so
 * (choosing/binding/applicability.ts, calls/resolve/index.ts, applying/context-provisions.ts).
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { ContextReading } from '../../surface/body/context-records.ts';
import { type Substitution, substitute } from '../../types/parts/substitution.ts';
import type { Type } from '../../types/type/index.ts';

/** A signature's context, both readings, each mapped as the signature's requirement maps it. */
export interface SignatureContext {
  /** Its written clause; none where it is inferred. */
  readonly written: Type | undefined;
  /** Its solved context (surface/declared/contexts.ts); none for none. */
  readonly solved: () => Type | undefined;
}

/** A context as a body reads it: its type, `inferred` while still being solved, or none. */
export type ReadContext = Type | 'inferred' | undefined;

/** `taken` as a body reading contexts by `reading` reads it (the banner). */
export function readContext(
  taken: SignatureContext | undefined,
  reading: ContextReading,
): ReadContext {
  if (taken === undefined) {
    return undefined;
  }
  return reading === 'solved' ? taken.solved() : (taken.written ?? 'inferred');
}

/** A context known whole, `type`, one a function value's type takes: either reading is it. */
export function knownContext(type: Type | undefined): SignatureContext | undefined {
  return type && { written: type, solved: () => type };
}

/** The context `declaration` takes, mapped by `substitution`; none for one taking none. */
export function signatureContext(
  checker: Pick<CheckerContext, 'declaredContextOf' | 'contextParameterOf' | 'typeRules'>,
  declaration: FunctionDeclaration,
  substitution: Substitution,
): SignatureContext | undefined {
  const declared = checker.declaredContextOf(declaration);
  if (declared === undefined) {
    return undefined;
  }
  const mapped = (type: Type) => substitute(type, substitution, checker.typeRules);
  return {
    written: declared.kind === 'written' ? mapped(declared.type) : undefined,
    solved: () => {
      const solved = checker.contextParameterOf(declaration)?.type;
      return solved && mapped(solved);
    },
  };
}

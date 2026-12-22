/**
 * The context a function a call may choose takes (§6.1), as the body checking the call reads it
 * (docs/work/done/inferred-contexts/design.md, "One context, two readings"): a provisional
 * pass reads it as declared, a written clause or `inferred`, one still being solved; every other
 * check reads it solved. Binding, noting a call's candidates and filling the chosen one's context
 * each read it so (choosing/binding/applicability.ts, calls/resolve/index.ts,
 * applying/context-provisions.ts).
 */

import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { ContextReading } from '../../../contexts/body/pass-records.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { DeclaredContext } from '../../../surface/declared/parameters.ts';
import { type Substitution, substitute } from '../../../types/parts/substitution.ts';
import type { Type } from '../../../types/type/index.ts';

/** A signature's context, both readings, each mapped as the signature's requirement maps it. */
export interface SignatureContext {
  readonly declared: DeclaredContext;
  /** Its solved context (constructs/declarations/functions/contexts/contexts.ts); none for none. */
  readonly solved: () => Type | undefined;
}

/** A context as a body reads it: as declared, or solved. */
export type ReadContext = DeclaredContext | { readonly kind: 'solved'; readonly type: Type };

/** `taken` as a body reading contexts by `reading` reads it (the banner); none for none. */
export function readContext(
  taken: SignatureContext | undefined,
  reading: ContextReading,
): ReadContext | undefined {
  if (reading === 'declared') {
    return taken?.declared;
  }
  const solved = taken?.solved();
  return solved && { kind: 'solved', type: solved };
}

/** The type `read` is known as; none for none or one still inferred. */
export function knownTypeOf(read: ReadContext | undefined): Type | undefined {
  return read?.kind === 'inferred' ? undefined : read?.type;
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
    declared:
      declared.kind === 'written' ? { kind: 'written', type: mapped(declared.type) } : declared,
    solved: () => {
      const solved = checker.contextParameterOf(declaration)?.type;
      return solved && mapped(solved);
    },
  };
}

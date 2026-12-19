/**
 * The signature rule (proposal 8, Rule 2): a function whose signature holds a value of a kind, a
 * future or resolver of it, a handle bound to the process, or a value whose release runs code of
 * it, is of that kind, and its head says so. It is checked once per function, a nested one's
 * included, on what its parameters take and its call gives; the data rule (data-kinds.ts) judges a
 * top-level function's signature (`signatureRefusal`) with its defaults and body, so one value per
 * function is reported.
 *
 * - An unmarked function holding a value of a kind is missing its mark, which the error says to
 *   write; one of a kind holding the other kind's is the kinds meeting, which no mark mends; and so
 *   is one holding values of both kinds, which no function may be.
 * - A value of the function's own mark variable is of its own mark: an async function's future, or a
 *   future of the `K in Persistence` its signature names.
 * - An async head's written result is read as written too: its call gives a future of the head's
 *   mark, so a written `Future<…>` of the other kind would otherwise go unread.
 * - A head naming its mark (`M fn`) names a mark parameter, or a requirement's associated type
 *   (`Self.Mode fn`) bounded to one member of the marks (`type Mode in Persistence`); an async
 *   head's is one of the two kinds, which its future takes.
 * - A host's extern is simple or live code (proposal 8, Rule 9): only the runtime runs ista code or
 *   fills an ista future, so one whose head, or else what its signature holds, makes it ista code,
 *   or code generic over its mark, is refused as such, rather than told to write the mark.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import { declaredFunctionName } from '../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import { awaits } from '../../../syntax/tokens/words/qualifiers.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { namedTypeText } from '../../../syntax/types/readings.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { isHostExtern } from '../../surface/declared/host-externs.ts';
import { isWithin } from '../../types/conditions/implication.ts';
import { markOfFunction, namedMarkOf } from '../../types/marks/function-marks.ts';
import { holdsBothKinds, isOneKind } from '../../types/marks/marks.ts';
import { markText } from '../../types/text/mark-text.ts';
import { typeText } from '../../types/text/type-text.ts';
import { isSimpleMark, kindType, persistenceOf } from '../../types/type/functions/code-marks.ts';
import type { Type } from '../../types/type/index.ts';

/** A type a signature holds, and where it is written. */
interface HeldInSignature {
  readonly at: AnchoredSpan;
  readonly type: Type;
}

/**
 * Reports what `declaration`'s head says of its mark that no head may: an async head of no kind, or
 * a mark naming none.
 */
export function checkSignatureKind(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
): void {
  if (awaits(declaration.qualifiers) && isSimpleMark(markOfFunction(checker, declaration))) {
    // A declared unmarked async head with no type parameters is generic over its mark (the
    // parser's), so one of no kind here is an extern or has type parameters.
    const form = declaration.isExtern ? 'extern' : 'generic';
    checker.report(module, checkerDiagnostics.unkindedFuture(declaration.name.span, form));
  }
  checkNamedMark(checker, module, declaration);
}

/**
 * Why `declaration`, of mark `own`, can't hold what its signature holds: a host's extern that is
 * no code a host may run, else the first value of a kind its mark refuses; undefined where none is.
 */
export function signatureRefusal(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
  own: Type,
): Diagnostic<AnchoredSpan> | undefined {
  const { returnType } = declaration;
  const writtenResult =
    awaits(declaration.qualifiers) && returnType !== undefined
      ? [{ at: returnType.span, type: checker.resolveType(module, returnType) }]
      : [];
  const held = [
    ...checker.parametersOf(declaration).map((parameter) => ({
      at: parameter.node.span,
      type: parameter.type,
    })),
    { at: returnType?.span ?? declaration.name.span, type: checker.resultOf(declaration) },
    ...writtenResult,
  ];
  if (isHostExtern(checker, declaration) && !isHostKind(checker, own, held)) {
    const { name } = declaration;
    return checkerDiagnostics.hostExternMark(name.span, name.text);
  }
  return heldKindRefusal(checker, {
    own,
    holder: `'${declaredFunctionName(declaration)}'`,
    held,
  });
}

/**
 * Whether a host's extern of mark `own`, holding `held`, is code a host may run: simple, holding
 * nothing of a kind but live, or live.
 */
function isHostKind(checker: CheckerContext, own: Type, held: readonly HeldInSignature[]): boolean {
  if (!isSimpleMark(own)) {
    return persistenceOf(own) === 'live';
  }
  const live = kindType(checker.typeRules, 'live');
  return held.every(({ type }) => isWithin(checker.valueKindsOf(type), live, checker.typeRules));
}

/** Code whose values are judged: its mark, how messages name it, and what it holds. */
export interface Holding {
  readonly own: Type;
  readonly holder: string;
  readonly held: readonly HeldInSignature[];
  /**
   * For simple code no mark can be written on, a constant's or a struct's defaults, what mends a
   * value of a kind instead; undefined for a function, whose mark is the remedy.
   */
  readonly remedy?: string | undefined;
}

/**
 * Why code of mark `own`, named `holder`, can't hold what `held` holds: the first value of a kind
 * its mark refuses, or of both kinds, which no code may hold; undefined where none is.
 */
export function heldKindRefusal(
  checker: CheckerContext,
  { own, holder, held, remedy }: Holding,
): Diagnostic<AnchoredSpan> | undefined {
  for (const { at, type } of held) {
    const kinds = checker.valueKindsOf(type);
    if (holdsBothKinds(kinds)) {
      return checkerDiagnostics.holdsBothKinds(at, typeText(type));
    }
    if (!isWithin(kinds, own, checker.typeRules)) {
      return refusalOf(at, { own, holder, remedy }, markText(kinds), typeText(type));
    }
  }
  return undefined;
}

function refusalOf(
  at: AnchoredSpan,
  { own, holder, remedy }: Pick<Holding, 'own' | 'holder' | 'remedy'>,
  kind: string,
  held: string,
): Diagnostic<AnchoredSpan> {
  if (!isSimpleMark(own)) {
    return checkerDiagnostics.kindsHeld(at, holder, markText(own), held);
  }
  return remedy === undefined
    ? checkerDiagnostics.unmarkedHolds(at, holder, kind, held)
    : checkerDiagnostics.unmarkableHolds(at, holder, kind, held, remedy);
}

/**
 * Reports the mark `declaration`'s head names (`M fn`), a defined, local or required function's,
 * where it is none: a mark parameter, or on a trait's requirement an associated type of its `Self`
 * bounded to marks (`Self.Mode fn`, `type Mode in Persistence`); one of the two kinds on an async head,
 * whose future takes it.
 */
export function checkNamedMark(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
): void {
  const { mark: written } = declaration;
  if (written === undefined) {
    return;
  }
  const mark = checker.resolveType(module, written);
  if (mark.kind === 'error') {
    return;
  }
  const text = namedTypeText(written);
  if (namedMarkOf(checker, declaration) === undefined) {
    checker.report(module, checkerDiagnostics.unknownMark(written.span, text));
  } else if (awaits(declaration.qualifiers) && !isOneKind(checker, mark)) {
    checker.report(module, checkerDiagnostics.asyncMarkNotKind(written.span, text));
  }
}

/**
 * The call rule (proposal 8, Rule 2): in code of a kind, every function called is unmarked or of
 * that kind, so ista code calls nothing live and live code nothing ista. It is checked where each
 * call is made, against the kind of the function the call stands in, never across the program.
 *
 * - A kind admits a callee that either kind may call (an unmarked one) or one of its own: the same
 *   kind, or the same kind variable, which an unmarked callee's own settles to at the call.
 * - Code of no kind of its own, an unmarked function's or a constant's, calling something of a
 *   kind is the function missing its mark, which the error says to write; code of a kind calling
 *   the other kind is the two kinds meeting, which no mark mends.
 * - A lambda or a local `fn` given no mark infers it from its body: calling a function of a kind,
 *   or handling a value of one, a call's type arguments' among them, makes it rely on its code's.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import { declaredFunctionName } from '../../../syntax/declarations/field-defaults.ts';
import { isBlockLambda } from '../../../syntax/expressions/closures/lambdas.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { FunctionFrame } from '../../contexts/body/function-frames.ts';
import { callsMadeWith, instantiatingTypesOf } from '../../contexts/calls/call-walks.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { originOf } from '../../contexts/synthesized.ts';
import type { UseSite } from '../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { NestedFunction } from '../../surface/body/checked-function.ts';
import type { FunctionCall, ResolvedCall } from '../../surface/calls/resolved-call.ts';
import { callSubstitution } from '../../surface/calls/witness-closing.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { kindOfFunction } from '../../types/marks/function-kinds.ts';
import { isSimpleMark, kindAdmits } from '../../types/marks/marks.ts';
import { substitute } from '../../types/parts/substitution.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { Type } from '../../types/type/index.ts';
import { markOrder, simpleMark } from '../../types/type/mark-orders.ts';
import { callMade } from '../choosing/calls-made.ts';
import type { Application } from '../choosing/choice.ts';

/**
 * The kind of the function `call` calls, as the call instantiates it: a requirement's through its
 * trait's `Self` and type parameters too.
 */
function kindOfCall(checker: CheckerContext, call: ResolvedCall): Type {
  const kind = kindOfFunction(checker, call.function);
  // Most marks are written, `"simple"` most of all, naming no type parameter to instantiate.
  if (kind.kind === 'literal') {
    return kind;
  }
  return substitute(kind, callSubstitution(call), checker.typeRules);
}

/**
 * The calls code making `call` makes whose functions `call` chooses: itself, and the functions among
 * its witnesses (`callsMadeWith`). A requirement among them is a witness of the caller's own
 * constraints, judged as the function its caller's caller chooses for it.
 */
function callsChosenBy(call: ResolvedCall): readonly ResolvedCall[] {
  return callsMadeWith(call).filter((each) => each === call || each.kind === 'function');
}

/**
 * The call `application` makes, as `instantiation` settles it, judged by the call rule where `at`
 * makes it in `frame`: the one seam every call the checker records goes through, written or made
 * for a construct (an operator's function, `iterate`, `toString`).
 */
export function judgedCall(
  context: Pick<BodyContext, 'report' | 'checker' | 'locals'>,
  made: {
    readonly at: AnchoredSpan;
    readonly frame: FunctionFrame;
    readonly application: Application;
    readonly instantiation: Pick<FunctionCall, 'typeArguments' | 'witnesses'>;
  },
): ResolvedCall {
  const call = callMade(made.application, made.instantiation);
  const { typeArguments } = made.instantiation;
  // A type argument a local's uses still decide, as `holder()`'s mark: judged once they have.
  context.locals.settledFor(typeArguments, (solved) =>
    judgeCall(context, made, { ...made.instantiation, typeArguments: typeArguments.map(solved) }),
  );
  return call;
}

/** Judges each call `made` makes, as `instantiation` settles it, by the call rule. */
function judgeCall(
  context: Pick<BodyContext, 'report' | 'checker' | 'locals'>,
  made: { readonly at: AnchoredSpan; readonly frame: FunctionFrame } & {
    readonly application: Application;
  },
  instantiation: Pick<FunctionCall, 'typeArguments' | 'witnesses'>,
): void {
  const call = callMade(made.application, instantiation);
  for (const each of callsChosenBy(call)) {
    checkCallKind(context, {
      at: made.at,
      frame: made.frame,
      calleeKind: kindOfCall(context.checker, each),
      callee: `'${declaredFunctionName(each.function)}'`,
    });
    for (const type of instantiatingTypesOf(each)) {
      handledBy(context.checker, made.frame, type);
    }
  }
}

/**
 * The least mark, from `start` up, of a function that makes `call` when called (proposal 8, Rules
 * 2–3): one allowing every call it makes and the values their type arguments hand it. A part of
 * the other kind is reported through `report`, `holder` naming the function, no mark allowing both.
 */
export function markMaking(
  checker: CheckerContext,
  made: {
    readonly call: ResolvedCall;
    readonly holder: string;
    readonly report: UseSite['report'];
  },
  start: Type,
): Type {
  let least = start;
  const allow = (
    kind: Type,
    refusal: (at: AnchoredSpan, mark: string) => Diagnostic<AnchoredSpan>,
  ) => {
    const joined = markOrder.join([least, kind], sameNormalForm);
    if (joined === undefined) {
      const refused = kindText(least);
      made.report((at) => refusal(at, refused));
    } else {
      least = joined;
    }
  };
  for (const each of callsChosenBy(made.call)) {
    const calleeKind = kindOfCall(checker, each);
    const callee = `'${declaredFunctionName(each.function)}'`;
    allow(calleeKind, (at, mark) =>
      checkerDiagnostics.kindsMeet(at, mark, kindText(calleeKind), callee),
    );
    for (const type of instantiatingTypesOf(each)) {
      for (const kind of checker.valueKindsOf(type)) {
        allow(kind, (at, mark) =>
          checkerDiagnostics.kindsHeld(at, made.holder, mark, typeText(type)),
        );
      }
    }
  }
  return least;
}

/**
 * The least mark of code making `call` (`markMaking`), from simple up; undefined where none allows
 * every call it makes and every value they hand it, both kinds meeting in them.
 */
export function leastMarkMaking(checker: CheckerContext, call: ResolvedCall): Type | undefined {
  let allowed = true;
  const refused = () => {
    allowed = false;
  };
  const least = markMaking(checker, { call, holder: '', report: refused }, simpleMark);
  return allowed ? least : undefined;
}

/**
 * Notes that `frame` handles a value of `type`, which it gives back: a nested function given no mark
 * infers it from what its body handles (proposal 8, Rule 2), the data rule's sites
 * (rules/kinds/data-kinds.ts). A body's own function infers nothing, so its kinds aren't asked.
 */
export function handledBy(checker: CheckerContext, frame: FunctionFrame, type: Type): Type {
  if (frame.reach !== undefined && !frame.reliesOnKind && checker.valueKindsOf(type).length > 0) {
    frame.relyOnKind();
  }
  return type;
}

/** A call to judge: where it is, the function whose code makes it, what it calls and its kind. */
interface CallOfKind {
  readonly at: AnchoredSpan;
  /** The function making the call, as it was when the call was made, which may complete later. */
  readonly frame: FunctionFrame;
  readonly calleeKind: Type;
  readonly callee: string;
}

/**
 * Reports `call` where its code's kind refuses it; a callee of a kind makes the code depend on its
 * own.
 */
export function checkCallKind(
  context: Pick<BodyContext, 'report' | 'locals'>,
  call: CallOfKind,
): void {
  // A mark a local's uses still decide, as `holder()`'s: judged once they have (Rule 3).
  context.locals.settledFor([call.calleeKind], (solved) =>
    judgeCallKind(context, { ...call, calleeKind: solved(call.calleeKind) }),
  );
}

/** Judges `call`, its callee's kind settled, as `checkCallKind` says. */
function judgeCallKind(context: Pick<BodyContext, 'report'>, call: CallOfKind): void {
  const { at, frame, calleeKind, callee } = call;
  const caller = frame.codeKind;
  if (!isSimpleMark(calleeKind)) {
    frame.relyOnKind();
  }
  if (kindAdmits(caller, calleeKind, sameNormalForm)) {
    return;
  }
  context.report(
    isSimpleMark(caller) && hasHead(frame.function)
      ? checkerDiagnostics.unmarkedCalls(at, callerName(frame), kindText(calleeKind), callee)
      : checkerDiagnostics.kindsMeet(at, kindText(caller), kindText(calleeKind), callee),
  );
}

/** How a message names a kind: `live`, `ista`, or the variable or union it is. */
export function kindText(kind: Type): string {
  return kind.kind === 'literal' ? String(kind.value) : typeText(kind);
}

/** How a message names the function `frame` checks. */
export function callerName(frame: FunctionFrame): string {
  return frame.function === undefined ? 'this code' : functionName(frame.function);
}

/**
 * Whether a mark can be declared on the head of `node`, a function checked: on any written, never
 * on one built for a sugar (checker/constructs/desugaring/), nor on a block (§6.5), which write
 * none.
 */
export function hasHead(node: NestedFunction | undefined): boolean {
  return (
    node === undefined ||
    (originOf(node) === undefined && !(node.kind === 'Lambda' && isBlockLambda(node)))
  );
}

/**
 * How a message names a nested function: by its name, a block (§6.5), a lambda, or the sugar it
 * was built for.
 */
export function functionName(node: NestedFunction): string {
  if (node.kind === 'FunctionDeclaration') {
    return `'${declaredFunctionName(node)}'`;
  }
  if (isBlockLambda(node)) {
    return 'a block';
  }
  return originOf(node)?.named ?? 'a lambda';
}

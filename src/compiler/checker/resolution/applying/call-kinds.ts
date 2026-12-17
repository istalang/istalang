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
import {
  declaredFunctionName,
  isFieldsFunction,
} from '../../../syntax/declarations/field-defaults.ts';
import { requiringTrait } from '../../../syntax/declarations/type-declarations.ts';
import { isBlockLambda } from '../../../syntax/expressions/closures/lambdas.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { parentOf } from '../../../syntax/tree/traversal.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { FunctionFrame } from '../../contexts/body/function-frames.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { originOf } from '../../contexts/synthesized.ts';
import type { UseSite } from '../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { NestedFunction } from '../../surface/body/checked-function.ts';
import { callsMadeWith, instantiatingTypesOf } from '../../surface/calls/call-walks.ts';
import type { FunctionCall, ResolvedCall } from '../../surface/calls/resolved-call.ts';
import { callSubstitution } from '../../surface/calls/witness-closing/index.ts';
import { unionOf } from '../../types/algebra/index.ts';
import { isWithin } from '../../types/conditions/implication.ts';
import { kindOfFunction } from '../../types/marks/function-kinds.ts';
import { holdsBothKinds, isMarkParameter } from '../../types/marks/marks.ts';
import { substitute } from '../../types/parts/substitution.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import { kindText } from '../../types/text/kind-text.ts';
import { typeText } from '../../types/text/type-text.ts';
import { isSimpleKind, simpleKind } from '../../types/type/functions/code-kinds.ts';
import type { OpenKey, Type } from '../../types/type/index.ts';
import { callMade } from '../choosing/calls-made.ts';
import type { Application } from '../choosing/choice.ts';

/**
 * The kind of the function `call` calls, as the call instantiates it: a requirement's through its
 * trait's `Self` and type parameters too.
 */
function kindOfCall(checker: CheckerContext, call: ResolvedCall): Type {
  return substitute(
    kindOfFunction(checker, call.function),
    callSubstitution(call),
    checker.typeRules,
  );
}

/** A function code making a call calls, and its kind there. */
interface ChosenCall {
  readonly call: ResolvedCall;
  readonly kind: Type;
}

/**
 * The calls code making `call` makes whose functions `call` chooses, each with its kind: itself,
 * and the functions among its witnesses (`callsMadeWith`). A requirement among them is a witness of
 * the caller's own constraints, judged as the function its caller's caller chooses for it.
 *
 * A witness of a generic required function is instantiated at the required function's own type
 * parameters, which each call through the requirement inside the callee decides. Its mark is one
 * of them: a call bounds its callee's mark by its caller's (§9.2), so each such call bounds it by
 * the callee's kind, and the call rule judges it there. So a witness's kind naming the required
 * function's own mark is judged here as the callee's: `K async fn total<F: Fetches, K in
 * Persistence>` called from ista code chooses a `fetch` generic over its mark, which runs in
 * `total`'s kind. Its other type parameters the inner call decides freely, bounded by nothing of
 * the callee's, so none of them is replaced.
 *
 * A fields function (a variant's constructor) chooses itself alone: its witnesses serve only its
 * defaults, which run in its own simple code, where its declaration judges every call they make;
 * a default naming a witness as a value (`= P.load`) calls nothing. So `E.A()` and the struct
 * literal leaving the same default, which records no call to judge, follow one rule.
 */
function callsChosenBy(checker: CheckerContext, call: ResolvedCall): readonly ChosenCall[] {
  const calleeKind = kindOfCall(checker, call);
  if (isFieldsFunction(call.function)) {
    return [{ call, kind: calleeKind }];
  }
  return callsMadeWith(call).flatMap((each) => {
    if (each === call) {
      return [{ call, kind: calleeKind }];
    }
    if (each.kind !== 'function') {
      return [];
    }
    const kind = kindOfCall(checker, each);
    const decidedInside = new Map(
      openKeysIn(kind)
        .filter((key) => isRequiredFunctionMark(checker, key))
        .map((key) => [key, calleeKind] as const),
    );
    return [{ call: each, kind: substitute(kind, decidedInside, checker.typeRules) }];
  });
}

/** Whether `key` is the mark parameter of a trait's required function, its own, not its trait's. */
function isRequiredFunctionMark(
  checker: Pick<CheckerContext, 'moduleOf' | 'inputs' | 'typeRules'>,
  key: OpenKey,
): boolean {
  if (key.kind !== 'TypeBinder' || !isMarkParameter(checker, key)) {
    return false;
  }
  const tree = checker.inputs.treeOf(checker.moduleOf(key));
  const declaration = parentOf(tree, key);
  return (
    declaration?.kind === 'FunctionDeclaration' && requiringTrait(tree, declaration) !== undefined
  );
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
  for (const { call: each, kind } of callsChosenBy(context.checker, call)) {
    checkCallKind(context, {
      at: made.at,
      frame: made.frame,
      calleeKind: kind,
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
    const joined = unionOf([least, kind], checker.typeRules);
    if (holdsBothKinds(joined)) {
      const refused = kindText(least);
      made.report((at) => refusal(at, refused));
    } else {
      least = joined;
    }
  };
  for (const { call: each, kind: calleeKind } of callsChosenBy(checker, made.call)) {
    const callee = `'${declaredFunctionName(each.function)}'`;
    allow(calleeKind, (at, mark) =>
      checkerDiagnostics.kindsMeet(at, mark, kindText(calleeKind), callee),
    );
    for (const type of instantiatingTypesOf(each)) {
      allow(checker.valueKindsOf(type), (at, mark) =>
        checkerDiagnostics.kindsHeld(at, made.holder, mark, typeText(type)),
      );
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
  const least = markMaking(checker, { call, holder: '', report: refused }, simpleKind);
  return allowed ? least : undefined;
}

/**
 * Notes that `frame` handles a value of `type`, which it gives back: a nested function given no mark
 * infers it from what its body handles (proposal 8, Rule 2), the data rule's sites
 * (rules/kinds/data-kinds.ts). A body's own function infers nothing, so its kinds aren't asked.
 */
export function handledBy(checker: CheckerContext, frame: FunctionFrame, type: Type): Type {
  if (
    frame.reach !== undefined &&
    !frame.reliesOnKind &&
    !isSimpleKind(checker.valueKindsOf(type))
  ) {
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
  context: Pick<BodyContext, 'report' | 'checker' | 'locals'>,
  call: CallOfKind,
): void {
  // A mark a local's uses still decide, as `holder()`'s: judged once they have (Rule 3).
  context.locals.settledFor([call.calleeKind], (solved) =>
    judgeCallKind(context, { ...call, calleeKind: solved(call.calleeKind) }),
  );
}

/** Judges `call`, its callee's kind settled, as `checkCallKind` says. */
function judgeCallKind(context: Pick<BodyContext, 'report' | 'checker'>, call: CallOfKind): void {
  const { at, frame, calleeKind, callee } = call;
  const caller = frame.codeKind;
  if (!isSimpleKind(calleeKind)) {
    frame.relyOnKind();
  }
  if (isWithin(calleeKind, caller, context.checker.typeRules)) {
    return;
  }
  context.report(
    isSimpleKind(caller) && hasHead(frame.function)
      ? checkerDiagnostics.unmarkedCalls(at, callerName(frame), kindText(calleeKind), callee)
      : checkerDiagnostics.kindsMeet(at, kindText(caller), kindText(calleeKind), callee),
  );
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

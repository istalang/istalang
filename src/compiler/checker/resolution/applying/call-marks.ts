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
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import { requiringTrait } from '../../../syntax/declarations/type-declarations.ts';
import { isBlockLambda } from '../../../syntax/expressions/closures/lambdas.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { parentOf } from '../../../syntax/tree/traversal.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { FunctionFrame } from '../../contexts/body/function-frames.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { originOf } from '../../contexts/synthesized.ts';
import { type UseSite, useSite } from '../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { NestedFunction } from '../../surface/body/checked-function.ts';
import { instantiatingTypesOf } from '../../surface/calls/call-walks.ts';
import type { FunctionCall, ResolvedCall } from '../../surface/calls/resolved-call.ts';
import { callSubstitution } from '../../surface/calls/witness-closing/index.ts';
import { unionOf } from '../../types/algebra/index.ts';
import { isWithin } from '../../types/conditions/implication.ts';
import { markOfFunction } from '../../types/marks/function-marks.ts';
import { holdsBothKinds, isMarkParameter } from '../../types/marks/marks.ts';
import { substitute } from '../../types/parts/substitution.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import { markText } from '../../types/text/mark-text.ts';
import { typeText } from '../../types/text/type-text.ts';
import { type MetRequirement, metRequirements } from '../../types/traits/met-requirements.ts';
import { traitBoundSubstitution } from '../../types/traits/trait-bounds/index.ts';
import {
  isConcreteMark,
  isSimpleMark,
  persistenceOf,
  simpleMark,
} from '../../types/type/functions/code-marks.ts';
import { type OpenKey, parameterType, type Type } from '../../types/type/index.ts';
import { callMade } from '../choosing/calls-made.ts';
import type { Application } from '../choosing/choice.ts';
import { judgeSettledConditions } from '../conformance/settling/instantiated.ts';

/**
 * The kind of the function `call` calls, as the call instantiates it: a requirement's through its
 * trait's `Self` and type parameters too.
 */
function markOfCall(checker: CheckerContext, call: ResolvedCall): Type {
  return substitute(
    markOfFunction(checker, call.function),
    callSubstitution(call),
    checker.typeRules,
  );
}

/** A function code making a call calls, and its mark there. */
interface ChosenCall {
  readonly call: ResolvedCall;
  readonly mark: Type;
}

/**
 * The calls code making `call` makes whose functions `call` chooses, each with its mark: itself,
 * and the witnesses its callee may run in that code's mark (`judgedWitnesses`). A requirement among
 * them is a witness of the caller's own constraints, judged as the function its caller's caller
 * chooses for it.
 *
 * A witness of a generic required function is instantiated at the required function's own type
 * parameters, which each call through the requirement inside the callee decides. Its mark is one
 * of them: a call bounds its callee's mark by its caller's (§9.2), so each such call bounds it by
 * the callee's mark, and the call rule judges it there. So a witness's mark naming the required
 * function's own mark is judged here as the callee's: `K async fn total<F: Fetches, K in
 * Persistence>` called from ista code chooses a `fetch` generic over its mark, which runs in
 * `total`'s mark. Its other type parameters the inner call decides freely, bounded by nothing of
 * the callee's, so none of them is replaced.
 */
function callsChosenBy(checker: CheckerContext, call: ResolvedCall): readonly ChosenCall[] {
  const calleeMark = markOfCall(checker, call);
  const witnesses = judgedWitnesses(checker, call).flatMap((each) => {
    if (each.kind !== 'function') {
      return [];
    }
    const mark = markOfCall(checker, each);
    const decidedInside = new Map(
      openKeysIn(mark)
        .filter((key) => isRequiredFunctionMark(checker, key))
        .map((key) => [key, calleeMark] as const),
    );
    return [{ call: each, mark: substitute(mark, decidedInside, checker.typeRules) }];
  });
  return [{ call, mark: calleeMark }, ...witnesses];
}

/**
 * The witnesses `call` carries, at any depth, that its callee may run in its caller's mark (§9.3):
 * every one but a witness of a requirement of a kind, `live` or `ista` as its trait bound reads it.
 * Generic code calling such a requirement is of its kind itself, so the call rule judges that call
 * in the callee's own body, and the callee's mark where it is called; code only naming the
 * witness as a value calls nothing (`fn loaderOf<P: Loads>() -> live async fn(Int) -> P: P.load`
 * called from unmarked code). What the witness calls through its own conditions runs inside it,
 * judged as it meets the requirement (conformance). A requirement of no kind is met by a function
 * of the implementing type's kind too, which unmarked generic code calls freely, so its witness is
 * judged here, named or called: the body records no difference.
 */
function judgedWitnesses(checker: CheckerContext, call: ResolvedCall): readonly ResolvedCall[] {
  return metRequirements(checker, call.witnesses).flatMap((met) =>
    isMarked(checker, met) ? [] : [met.witness, ...judgedWitnesses(checker, met.witness)],
  );
}

/** Whether `met`'s required function is `live` or `ista` as its trait bound instantiates it. */
function isMarked(checker: CheckerContext, met: MetRequirement): boolean {
  const kind = substitute(
    markOfFunction(checker, met.required),
    traitBoundSubstitution(met.traitBound, parameterType(met.parameter)),
    checker.typeRules,
  );
  return persistenceOf(kind) !== undefined;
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
  context: Pick<BodyContext, 'report' | 'checker' | 'locals' | 'module'>,
  made: {
    readonly at: AnchoredSpan;
    readonly frame: FunctionFrame;
    readonly application: Application;
    readonly instantiation: Pick<FunctionCall, 'typeArguments' | 'witnesses'>;
  },
): ResolvedCall {
  const call = callMade(made.application, made.instantiation);
  // A type argument a local's uses still decide, as `holder()`'s mark: judged by the call rule
  // once they have.
  judgedOnceSettled(
    context,
    useSite(context.checker, context.module, made.at),
    { signature: made.application.signature, typeArguments: made.instantiation.typeArguments },
    (typeArguments) => judgeCall(context, made, { ...made.instantiation, typeArguments }),
  );
  return call;
}

/**
 * Runs `judge` with `instance`'s type arguments as a body's locals' uses settle them, at once where
 * none holds one, the conditions on its type parameters judged again at `site` where they changed
 * (§9.2: a mark no use bounds settles as the calling code's mark, so `const timer =
 * time.delay(1s)` in simple code is 5613): the one deferral every instantiation a body records goes
 * through, a call's (`judgedCall`) and a function named as a value's (`recordedValue`).
 */
export function judgedOnceSettled(
  context: Pick<BodyContext, 'locals'>,
  site: UseSite,
  instance: {
    readonly signature: Pick<Application['signature'], 'typeParameters' | 'mapping'>;
    readonly typeArguments: readonly Type[];
  },
  judge: (typeArguments: readonly Type[]) => void = () => undefined,
): void {
  const { signature, typeArguments } = instance;
  context.locals.settledFor(typeArguments, (solved) => {
    const settled = typeArguments.map(solved);
    if (settled.some((type, index) => type !== typeArguments[index])) {
      judgeSettledConditions(site, signature, settled);
    }
    judge(settled);
  });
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
  for (const { call: each, mark } of callsChosenBy(context.checker, call)) {
    checkCallMark(context, {
      at: made.at,
      frame: made.frame,
      calleeMark: mark,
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
    allowed: Type,
    refusal: (at: AnchoredSpan, mark: string) => Diagnostic<AnchoredSpan>,
  ) => {
    const joined = unionOf([least, allowed], checker.typeRules);
    if (holdsBothKinds(joined)) {
      const refused = markText(least);
      made.report((at) => refusal(at, refused));
    } else {
      least = joined;
    }
  };
  for (const { call: each, mark: calleeMark } of callsChosenBy(checker, made.call)) {
    const callee = `'${declaredFunctionName(each.function)}'`;
    allow(calleeMark, (at, mark) =>
      checkerDiagnostics.kindsMeet(at, mark, markText(calleeMark), callee),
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
  const least = markMaking(checker, { call, holder: '', report: refused }, simpleMark);
  return allowed ? least : undefined;
}

/**
 * Notes that `frame` handles a value of `type`, which it gives back: a nested function given no mark
 * infers it from what its body handles (proposal 8, Rule 2), the data rule's sites
 * (rules/kinds/data-kinds.ts). A body's own function infers nothing, so its kinds aren't asked. Kinds
 * a scope still infers decide nothing yet: the record handing it on is written again once they
 * settle (body-checker/index.ts `#keep`), so `mkD(fn(): nothing())` relies on no kind once its `M`
 * settles as `Never`.
 */
export function handledBy(checker: CheckerContext, frame: FunctionFrame, type: Type): Type {
  if (frame.reach === undefined || frame.reliesOnMark) {
    return type;
  }
  const kinds = checker.valueKindsOf(type);
  if (!isSimpleMark(kinds) && openKeysIn(kinds).length === 0) {
    frame.relyOnMark();
  }
  return type;
}

/**
 * Notes, as `declaration` is chosen for a call `frame`'s code makes, that the code relies on its
 * kind where no instantiation changes it, a `live` or `ista` head: a nested function given no mark
 * takes its mark from the calls its body makes (§6.4, §9.2) before the scope around it settles
 * what its position expects, so an open expected mark never decides it
 * (`live fn a() -> Int: run(box { l() }, 1)`). A kind an instantiation decides is noted once the
 * call is judged (`judgeCallMark`).
 */
export function noteChosenMark(
  checker: CheckerContext,
  frame: FunctionFrame,
  declaration: FunctionDeclaration,
): void {
  const kind = markOfFunction(checker, declaration);
  if (isConcreteMark(kind) && !isSimpleMark(kind)) {
    frame.relyOnMark();
  }
}

/** A call to judge: where it is, the function whose code makes it, what it calls and its kind. */
interface JudgedCall {
  readonly at: AnchoredSpan;
  /** The function making the call, as it was when the call was made, which may complete later. */
  readonly frame: FunctionFrame;
  readonly calleeMark: Type;
  readonly callee: string;
}

/**
 * Reports `call` where its code's mark refuses it; a callee of a kind makes the code depend on its
 * own.
 */
export function checkCallMark(
  context: Pick<BodyContext, 'report' | 'checker' | 'locals'>,
  call: JudgedCall,
): void {
  // A mark a local's uses still decide, as `holder()`'s: judged once they have (Rule 3).
  context.locals.settledFor([call.calleeMark], (solved) =>
    judgeCallMark(context, { ...call, calleeMark: solved(call.calleeMark) }),
  );
}

/** Judges `call`, its callee's mark settled, as `checkCallMark` says. */
function judgeCallMark(context: Pick<BodyContext, 'report' | 'checker'>, call: JudgedCall): void {
  const { at, frame, calleeMark, callee } = call;
  const caller = frame.codeMark;
  if (!isSimpleMark(calleeMark)) {
    frame.relyOnMark();
  }
  if (isWithin(calleeMark, caller, context.checker.typeRules)) {
    return;
  }
  context.report(
    isSimpleMark(caller) && hasHead(frame.function)
      ? checkerDiagnostics.unmarkedCalls(at, callerName(frame), markText(calleeMark), callee)
      : checkerDiagnostics.kindsMeet(at, markText(caller), markText(calleeMark), callee),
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

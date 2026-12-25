/**
 * Resolving a call in a body (§6.1, §6.2, §10.2): applied as every call is
 * (resolution/applying/applied-call.ts), chosen, instantiated with its constraints met and its
 * arguments fitted, so their implicit conversions are too, then recorded for lowering with what
 * only a written call has: its receiver, the places it changes, and a report about a call nothing
 * takes. Choosing comes first; the rest waits for the constraint scope the call stands in to settle
 * (wiring/body/scopes/constraint-scope/index.ts), and so does reporting a call no candidate takes
 * while what it is given is still open there, which then reads its arguments as they settled.
 *
 * - An argument whose type the chosen function decides (a bare variant, a lambda with an untyped
 *   parameter, an empty `[]`, a literal holding one) is a placeholder of the scope, judged once
 *   what its parameter expects of it is known, so its result bounds type parameters
 *   (constructs/expressions/postponed.ts).
 * - A method call records its receiver with the call, as lowering passes it first (§6.2). A
 *   receiver the chosen function's `self` takes by reference must be a place that may change.
 * - An argument of the error type was already reported, so the call reports nothing more.
 * - A failure is explained as precisely as the candidates allow (explanations.ts); a call still
 *   being written records what each argument written so far is expected to be, for tools
 *   (written-expectations.ts).
 * - Calling `dispose` directly is refused, since the runtime calls it once nothing holds a value
 *   (§16). The rules every call obeys, witnesses of constraints included, apply where the call is
 *   made (resolution/choosing/calls-made.ts).
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { Call } from '../../../../syntax/expressions/calls/index.ts';
import { callTypeArguments } from '../../../../syntax/expressions/calls/readings.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { readingOf } from '../../../contexts/body/pass-records.ts';
import { bodySite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { ImplicitRole, ResolvedSite } from '../../../surface/calls/call-sites.ts';
import { isCalling } from '../../../surface/calls/call-sites.ts';
import { callCandidate } from '../../../surface/calls/resolved-call.ts';
import { constructorField } from '../../../surface/fields/named-variants.ts';
import type { Inference } from '../../../types/inference/infer.ts';
import { reachesError } from '../../../types/inference/system-reading.ts';
import { mentionsOnlyPlaceholders } from '../../../types/inference/variables.ts';
import { noSubstitution } from '../../../types/parts/substitution.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { checkKeyArguments } from '../../../types/written/keys/key-types.ts';
import {
  type AppliedCall,
  type CallApplication,
  type CallChoice,
  chooseCall,
  completeCall,
} from '../../applying/applied-call.ts';
import { passedViews, withSolvedTypes } from '../../applying/argument-fit.ts';
import { judgedCall, noteChosenMark } from '../../applying/call-marks.ts';
import { captureProviders, fillCalleeContext } from '../../applying/context-provisions.ts';
import type { CallArgument } from '../../choosing/binding/call-arguments.ts';
import {
  type ReadContext,
  readContext,
  signatureContext,
} from '../../choosing/binding/signature-contexts.ts';
import type { Candidate } from '../../choosing/candidates.ts';
import type { Application } from '../../choosing/choice.ts';
import { numericLeaves } from '../../choosing/ranking/numeric-preferences.ts';
import type { ChosenInstantiation } from '../../chosen-instantiation.ts';
import { settlingAt } from '../../conformance/conformance.ts';
import { changeReceiver } from '../places.ts';
import { explainNone } from './explanations.ts';
import { expectWrittenArguments } from './written-expectations.ts';

/**
 * An argument as written: its node, how it is passed, and its type, a placeholder of the call's
 * constraint scope where the scope checks it once it knows what the call expects of it
 * (wiring/body/scopes/constraint-scope/index.ts); its name when named. A spread's node is what it
 * spreads, its type that of its items, which fit the rest parameter's element exactly: the items
 * are copied or iterated as they are (§6.1). A call's trailing lambda (`Call.trailing`, §6.5) is
 * its last, which binding takes apart from the others (`bindingInputs`).
 */
export interface WrittenArgument extends Omit<CallArgument, 'name' | 'exact'> {
  readonly node: Expression;
  readonly name?: Identifier | undefined;
}

/** A written call once its arguments have been checked, before selecting what it invokes. */
export interface WrittenCall {
  readonly node: Call;
  readonly expected: Type | undefined;
  readonly typeArguments: readonly Type[] | undefined;
  readonly written: readonly WrittenArgument[];
}

/** A call to resolve, as written. */
export interface CallRequest {
  readonly site: ResolvedSite;
  /**
   * What the call does at `site` where the language makes it (§10.2), which records it as every
   * implicit call is; none for a call or an operator written.
   */
  readonly role?: ImplicitRole | undefined;
  /** The function's name, or the operator, as messages name the call. */
  readonly name: string;
  readonly candidates: readonly Candidate[];
  readonly arguments: readonly WrittenArgument[];
  readonly typeArguments: readonly Type[] | undefined;
  readonly expected: Type | undefined;
  /** How a call no candidate takes reads: as a call, or as an operator on its operands. */
  readonly form: 'call' | 'operator';
  /** A method call's receiver, its first argument (§6.2). */
  readonly receiver?: Expression;
  /** What to report instead when no candidate takes the arguments, if anything. */
  readonly hint?: () => Diagnostic<AnchoredSpan> | undefined;
  /**
   * The expression the call is, which its constraint scope records once it settles: a written
   * call's; none for an operator's or an index's, whose own handler records it.
   */
  readonly recorded?: Expression | undefined;
}

/**
 * Resolves `request`, joining the current constraint scope
 * (wiring/body/scopes/constraint-scope/index.ts), which records the call once it settles: what it
 * yields, open until then, or the error type after a report.
 */
export function resolveCall(context: BodyContext, request: CallRequest): Type {
  const { site } = request;
  noteCandidates(context, request);
  const scope = context.scopes.root;
  // An argument the scope still infers into is reported once it settles; a placeholder alone, which
  // reads as `_`, at once, as an argument the call decides always was.
  const openArguments = request.arguments.flatMap(({ type }) =>
    type !== undefined && context.scopes.holds(type) && !mentionsOnlyPlaceholders(type)
      ? [type]
      : [],
  );
  const meetsScope =
    request.arguments.some(({ type }) => context.scopes.holds(type)) ||
    context.scopes.holds(request.expected);
  // A candidate meets the scope's variables only through what it is given or expected to give;
  // where neither holds one, its system starts empty, and committing it adds its own.
  const { applying, choice } = chosenCall(context, request, meetsScope ? scope : undefined);
  if (choice.kind !== 'chosen') {
    const knownTie =
      choice.kind === 'several' &&
      openArguments.every(
        (type) => scope !== undefined && numericLeaves(type, scope.reading).known,
      );
    if (openArguments.length > 0 && !knownTie) {
      reportUnmade(context, request, choice);
    } else {
      choice.report();
      context.scopes.abandon(request.arguments.map(({ type }) => type));
      expectWrittenArguments(context, applying);
    }
    return errorType;
  }
  const { application: chosen } = choice;
  noteChosenMark(context.checker, context.functions.current, chosen.signature.declaration);
  const settling = settlingAt(bodySite(context, site), chosen.signature);
  const viewed = viewedBy(context, { request, applying }, chosen);
  return context.scopes.join({
    node: request.recorded,
    inference: chosen.inference,
    type: chosen.inference.open(chosen.signature.result()),
    settling,
    complete: () => completeResolved(context, viewed.request, viewed.applying, chosen),
  });
}

/**
 * `request` and its application, each `&` of a narrowed variable passed as `chosen` takes it
 * (argument-fit.ts `passedViews`): decided here, where the call stands, and read by both from now on.
 */
function viewedBy(
  context: BodyContext,
  { request, applying }: { readonly request: CallRequest; readonly applying: CallApplication },
  chosen: Application,
): { readonly request: CallRequest; readonly applying: CallApplication } {
  const viewed = passedViews(context, request.arguments, chosen);
  return {
    request: { ...request, arguments: viewed },
    applying: { ...applying, arguments: viewed.map(appliedArgumentOf) },
  };
}

/**
 * How `request` is applied, its candidates' systems copies of `scope`'s, and the one it chooses
 * (`chooseCall`, which settles what its arguments hold and chooses again where none takes them).
 */
function chosenCall(
  context: BodyContext,
  request: CallRequest,
  scope: Inference | undefined,
): { readonly applying: CallApplication; readonly choice: CallChoice } {
  const applying = applicationOf(context, request, scope);
  return { applying, choice: chooseCall(context, applying) };
}

/** How `request` is applied, its candidates' systems copies of `scope`'s, if one is open. */
function applicationOf(
  context: BodyContext,
  request: CallRequest,
  scope: Inference | undefined,
): CallApplication {
  const { site } = request;
  const written = request.arguments;
  return {
    span: site.span,
    site,
    node: site,
    name: request.name,
    candidates: request.candidates,
    arguments: written.map(appliedArgumentOf),
    typeArguments: request.typeArguments,
    expected: request.expected,
    scope,
    none: (reasons, given) => {
      const hint = request.hint?.();
      if (hint === undefined) {
        const read = written.map((argument, index) => ({ ...argument, type: given[index]?.type }));
        explainNone(context, { ...request, arguments: read }, reasons);
      } else {
        context.report(hint);
      }
    },
  };
}

/**
 * A call no candidate takes, whose arguments' types are still open in its constraint scope: what
 * they would have bounded gets the error type, and once the scope is solved the call is chosen
 * again among its candidates with their types solved, which reports why none takes them as their
 * own types read. One a candidate takes then is reported all the same: what the scope settled read
 * it as no call, its value the error type, so it can't be made as it settled (5380).
 *
 * A failure no error its arguments met explains (`abandonUnmade`) is the call's own to report
 * (`unexplained`, the choice made as it failed). Its arguments settled to the error type by this
 * abandoning leave the choice made now saying nothing, so the one made as the call failed reports,
 * its arguments read as they stood open then. One an error explains says nothing more, chosen once
 * they settle or not, as a function value's refusal (constructs/expressions/calls/value-calls.ts).
 */
function reportUnmade(
  context: BodyContext,
  request: CallRequest,
  failed: Exclude<CallChoice, { kind: 'chosen' }>,
): void {
  const explained = abandonUnmade(
    context,
    request.arguments.map(({ type }) => type),
  );
  const unexplained = explained ? undefined : failed;
  context.scopes.whenSolved((solved) => {
    const settled = { ...request, arguments: withSolvedTypes(request.arguments, solved) };
    const applying = applicationOf(context, settled, undefined);
    const choice = chooseCall(context, applying);
    if (choice.kind === 'chosen') {
      if (unexplained !== undefined) {
        context.report(checkerDiagnostics.undecidedCall(request.site.span, request.name));
      }
      return;
    }
    const abandonedHere =
      unexplained !== undefined && settled.arguments.some(({ type }) => type?.kind === 'error');
    (abandonedHere ? unexplained : choice).report();
    expectWrittenArguments(context, applying);
  });
}

/**
 * Gives the error type where `types`, the arguments of a call that can't be made, go while still
 * open (`scopes.abandon`): whether an error they met explains its failure. That is read first: an
 * error met is another failure's, reported by its owner, while the call's own abandoning, read as
 * one, would leave the failure it must report unreported (system-reading.ts `reachesError`).
 */
export function abandonUnmade(context: BodyContext, types: readonly (Type | undefined)[]): boolean {
  const reading = context.scopes.root?.reading;
  const explained =
    reading !== undefined &&
    types.some((type) => type !== undefined && reachesError(type, reading));
  context.scopes.abandon(types);
  return explained;
}

/**
 * The context whose fields a candidate's `declaration` may read of the frames around its call, its
 * own parameters open, as the body's pass reads it (choosing/binding/signature-contexts.ts).
 */
function providedNeedOf(context: BodyContext, { declaration }: Candidate): ReadContext | undefined {
  const taken = signatureContext(context.checker, declaration, noSubstitution);
  return readContext(taken, readingOf(context.provisional));
}

/**
 * Notes what `request`'s candidates need before one is chosen: the contexts around it that may
 * provide theirs, captured now (applying/context-provisions.ts), and the candidates themselves.
 */
function noteCandidates(context: BodyContext, request: CallRequest): void {
  captureProviders(
    context,
    request.candidates.map((each) => providedNeedOf(context, each)),
  );
  context.calls.recordCandidates(
    request.site,
    request.candidates.map(({ declaration }) =>
      callCandidate(
        declaration,
        context.checker.functionAliasOf(declaration) ?? declaration,
        request.receiver,
      ),
    ),
  );
}

/** Completes the call `request` makes, once its system is settled, recording it; its type. */
function completeResolved(
  context: BodyContext,
  request: CallRequest,
  applying: CallApplication,
  chosen: Application,
): Type {
  const applied = completeCall(context, applying, chosen);
  if (applied === undefined) {
    return errorType;
  }
  const { site, role, receiver } = request;
  const { signature } = applied.application;
  recordChosen(context, {
    site,
    role,
    arguments: request.arguments,
    application: applied.application,
    instantiation: applied.instantiation,
    receiver,
  });
  if (receiver !== undefined && signature.parameters[0]?.passing.kind === 'reference') {
    changeReceiver(context, receiver);
  }
  recordWrittenNames(context, request, applied);
  return applied.result;
}

/** A committed constructor call names its labelled fields; explicit key arguments name theirs. */
function recordWrittenNames(
  context: BodyContext,
  request: CallRequest,
  applied: AppliedCall,
): void {
  const { site } = request;
  const chosen = applied.application;
  if (isCalling(site)) {
    const args = callTypeArguments(site);
    if (args !== undefined) {
      checkKeyArguments(
        context,
        chosen.candidate.declaration,
        args,
        applied.instantiation.typeArguments,
      );
    }
  }
  for (const { name } of request.arguments) {
    if (name !== undefined) {
      const field = constructorField(
        context.checker,
        chosen.candidate.declaration,
        name.text,
        applied.result,
      );
      if (field !== undefined) {
        context.recordField(name, field);
      }
    }
  }
}

/** A written argument as choosing and applying see it, retaining its producer and source site. */
export function appliedArgumentOf(
  argument: WrittenArgument,
): CallArgument & { readonly node: Expression } {
  return { ...argument, name: argument.name?.text, exact: argument.isSpread === true };
}

/** A chosen function, instantiated, at the site calling it. */
interface Chosen {
  readonly site: ResolvedSite;
  readonly role: ImplicitRole | undefined;
  /** What the call passes, numbered as its binding numbers them. */
  readonly arguments: readonly WrittenArgument[];
  readonly application: Application;
  readonly instantiation: ChosenInstantiation;
  readonly receiver?: Expression | undefined;
}

/**
 * Records the call `chosen` makes, where its code's mark lets it make it (§9.1), the code being the
 * function checked, which settling a scope runs in again (wiring/body/scopes/body-scopes.ts). That
 * it may make it at all, since only the runtime calls a `dispose` (§16), is checked once the body
 * is (rules/disposal/disposal.ts).
 */
function recordChosen(context: BodyContext, chosen: Chosen): void {
  const { site, role, application, instantiation, receiver } = chosen;
  const frame = context.functions.current;
  const call = judgedCall(context, { at: site.span, frame, application, instantiation });
  const recorded = receiver === undefined ? call : { ...call, receiver };
  if (role === undefined) {
    context.calls.record(site, recorded);
  } else {
    context.implicit.record(site, role, recorded);
  }
  fillCalleeContext(context, {
    site,
    span: site.span,
    application,
    instantiation,
    argumentOf: (argument) => chosen.arguments[argument],
  });
}

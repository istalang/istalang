/**
 * A call applied: chosen among its candidates, instantiated with its constraints met, and its
 * arguments fitted to what they fill (§8.1, §6.2). Written calls
 * (resolution/calls/resolve/index.ts) and the calls the language makes (implicit.ts) apply through
 * here, each saying how a call nothing takes is reported and recording what it made; so choosing,
 * ranking the implicit conversions (choosing/choice.ts) and fitting an argument, its conversion and
 * wraps included (argument-fit.ts), each happen in one place for every call. Choosing
 * (`chooseCall`) and completing (`completeCall`) are apart, so a written call completes once the
 * constraint scope it stands in settles (wiring/body/scopes/constraint-scope/index.ts); a call the
 * language makes applies at once (`applyCall`).
 *
 * - An argument of the error type was reported already, so a call nothing chosen for reports
 *   nothing more, while one chosen all the same judges its other arguments.
 * - A call through a union's trait is a candidate only where the union meets the trait (§8.2,
 *   applying/trait-calls.ts); one that inferred the trait's arguments is judged once they are,
 *   and closed with them, or made through the function declared for the union whole instead.
 * - A call several candidates take alike is ambiguous, named as `name` says; several traits a
 *   union meets requiring the function called on it are reported as such.
 * - A choice no candidate is left for, where a question past its budget counted as no, is reported
 *   as too large to decide, not as a mismatch (proposal 21, Rule 2).
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import { directFunction } from '../../../binder/function-names.ts';
import { endsInTrailingLambda } from '../../../syntax/expressions/calls/readings.ts';
import { isBlockLambda } from '../../../syntax/expressions/closures/lambdas.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import { readingOf } from '../../contexts/body/pass-records.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { bodySite, type UseSite } from '../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { expectedFunction } from '../../types/fitting/expected/index.ts';
import type { Inference } from '../../types/inference/infer.ts';
import { substitute } from '../../types/parts/substitution.ts';
import { mentionsError } from '../../types/parts/type-parts.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { Type } from '../../types/type/index.ts';
import { traitNameOf } from '../../types/type/traits/trait.ts';
import type { CallArgument, Inapplicability } from '../choosing/binding/call-arguments.ts';
import type { Candidate } from '../choosing/candidates.ts';
import {
  type Application,
  type Choice,
  choose,
  chosenWithBudgetHolding,
} from '../choosing/choice.ts';
import type { ChosenInstantiation } from '../chosen-instantiation.ts';
import { instantiate } from '../conformance/conformance.ts';
import { traitCallOriginOf, traitMetBy } from '../conformance/union-traits.ts';
import {
  argumentListText,
  filledTypes,
  fitArguments,
  recordArgumentKeys,
  withSolvedTypes,
} from './argument-fit.ts';
import { hintLiteralsSettledOnBound } from './literal-settled-on-bound.ts';
import { explainedCaptures } from './misfits/captured-sends.ts';
import { explainedItems } from './misfits/refused-items.ts';
import { closedTraitCall, metThroughTraits } from './trait-calls.ts';

/** A call to apply: where it stands, how reports name it, what it may call and is given. */
export interface CallApplication {
  readonly span: AnchoredSpan;
  /** The call's node, which its variables stand at (types/inference/variables.ts), if written. */
  readonly site?: NodeOf<string> | undefined;
  /** The node it is made at, written or made by the language, which a choice made now names. */
  readonly node: NodeOf<string>;
  /** The function's name, or the operator, as an ambiguity names the call. */
  readonly name: string;
  readonly candidates: readonly Candidate[];
  readonly arguments: readonly (CallArgument & { readonly node?: Expression | undefined })[];
  readonly typeArguments?: readonly Type[] | undefined;
  /** The type the call is to give, which advises its type arguments once it is chosen. */
  readonly expected?: Type | undefined;
  /**
   * The inference of the constraint scope the call joins
   * (wiring/body/scopes/constraint-scope/index.ts), which each candidate's system starts as a copy
   * of; none for a call settled on its own.
   */
  readonly scope?: Inference | undefined;
  /**
   * Reports why no candidate takes `given`, its arguments as the choice read them, settled where it
   * settled them, given each candidate's reason.
   */
  readonly none: (reasons: readonly Inapplicability[], given: CallApplication['arguments']) => void;
}

/** A call made: what was chosen and instantiated, what each argument fills, and what it gives. */
export interface AppliedCall {
  readonly application: Application;
  readonly instantiation: ChosenInstantiation;
  /** The type of the parameter each argument fills, by position, instantiated. */
  readonly filled: readonly (Type | undefined)[];
  readonly result: Type;
}

/** Applies `request` at once, as the outermost call; undefined after reporting why it can't be made. */
export function applyCall(context: BodyContext, request: CallApplication): AppliedCall | undefined {
  const choice = chooseCall(context, request);
  if (choice.kind !== 'chosen') {
    choice.report();
    return undefined;
  }
  return completeCall(context, request, choice.application);
}

/** A call can report its failure now, or once its argument types have settled. */
export type CallChoice =
  | Extract<Choice, { kind: 'chosen' }>
  | { readonly kind: 'none' | 'several'; readonly report: () => void };

/** What choosing for `request` takes beside its arguments: how they end, and where it stands. */
function choosingOf(context: BodyContext, request: CallApplication): Parameters<typeof choose>[3] {
  return {
    contextReading: readingOf(context.provisional),
    endsInTrailing: endsInTrailingLambda(request.node),
    written: request.typeArguments,
    site: request.site,
    scope: request.scope,
  };
}

/**
 * Chooses from the arguments alone. The caller decides when an unchosen call is reported. Once one
 * function is chosen, the call's expected type advises its result, made only for the choice, never
 * for a probe.
 */
export function chooseCall(context: BodyContext, request: CallApplication): CallChoice {
  const { checker } = context;
  const candidates = metThroughTraits(checker, request.candidates);
  const given = choosingOf(context, request);
  const argumentsGiven = request.arguments.map((argument) =>
    argument.type === undefined ||
    argument.node === undefined ||
    argument.numeric !== undefined ||
    argument.isSpread === true
      ? argument
      : { ...argument, ...checker.producerOf(context.module, argument.node, argument.type) },
  );
  const choice = choiceOf(context, candidates, argumentsGiven, given);
  const types = request.arguments.map(({ type }) => type);
  const settled =
    choice.kind === 'chosen' ? undefined : context.scopes.settledToChoose(types, request.node);
  if (settled !== undefined) {
    // A choice made now first settles what its arguments hold, each by its own policy (Rule 2,
    // §8.1); one nothing decided yet was reported where it was left open, so it says no more.
    if (settled.some((type) => type !== undefined && mentionsError(type))) {
      return { kind: 'none', report: () => undefined };
    }
    const retried = request.arguments.map((argument, index) => ({
      ...argument,
      type: settled[index],
    }));
    return chooseCall(context, { ...request, arguments: retried });
  }
  if (choice.kind !== 'chosen') {
    // An argument of the error type was reported already; it fits anything, so a call it leaves no
    // single function for reports nothing more, and one it leaves one still judges the others.
    const report = () => {
      if (!request.arguments.some(({ type }) => type?.kind === 'error')) {
        const askedAgain = () =>
          chosenWithBudgetHolding(checker, candidates, argumentsGiven, given) ?? choice;
        reportUnchosen(context, request, choice, askedAgain);
      }
    };
    return { kind: choice.kind, report };
  }
  if (
    candidates.length > 1 &&
    choseOnBudget(context, candidates, { ...request, arguments: argumentsGiven }, choice)
  ) {
    const question = `Which '${request.name}' this calls`;
    return {
      kind: 'none',
      report: () => context.report(checkerDiagnostics.questionTooLarge(request.span, question)),
    };
  }
  const { application } = choice;
  application.inference.expect(application.signature.result(), request.expected);
  return choice;
}

/**
 * Whether `choice` may have ruled a candidate out on a question past its budget, counted as no:
 * asked again with it holding, it chooses otherwise, so no one function is decided (Rule 2).
 */
function choseOnBudget(
  context: BodyContext,
  candidates: readonly Candidate[],
  request: CallApplication,
  choice: Extract<Choice, { readonly kind: 'chosen' }>,
): boolean {
  const given = choosingOf(context, request);
  const again = chosenWithBudgetHolding(context.checker, candidates, request.arguments, given);
  return (
    again !== undefined &&
    (again.kind !== 'chosen' ||
      again.application.candidate.declaration !== choice.application.candidate.declaration)
  );
}

/**
 * The choice among `candidates` for `callArguments`: as they stand; where none takes them and one
 * holds what a local's uses still decide, asked again noting a use the local refuses, which is the
 * error at that use once the local settles, naming the earlier (proposal 21, Rule 3), so the call
 * is made all the same.
 */
function choiceOf(
  context: BodyContext,
  candidates: readonly Candidate[],
  callArguments: CallApplication['arguments'],
  given: Parameters<typeof choose>[3],
): Choice {
  const { checker } = context;
  const choice = choose(checker, candidates, callArguments, given);
  if (choice.kind !== 'none' || !callArguments.some(({ type }) => holdsOpen(context, type))) {
    return choice;
  }
  const noted = choose(checker, candidates, callArguments, {
    ...given,
    notesConflictingUses: true,
  });
  return noted.kind === 'chosen' ? noted : choice;
}

/**
 * Reports why `request` chose no function: several taking it alike; else, asked again with a
 * question past its budget holding (`askedAgain`), as too large to decide where that chooses, or
 * by why each candidate takes it not, a part decidable failing it.
 */
function reportUnchosen(
  context: BodyContext,
  request: CallApplication,
  choice: Exclude<Choice, { readonly kind: 'chosen' }>,
  askedAgain: () => Choice,
): void {
  if (choice.kind === 'several') {
    context.report(ambiguity(context.checker, request, choice.tied));
    return;
  }
  const again = askedAgain();
  if (again.kind === 'none') {
    request.none(again.reasons, request.arguments);
  } else {
    const question = `Which '${request.name}' this calls`;
    context.report(checkerDiagnostics.questionTooLarge(request.span, question));
  }
}

/**
 * `site`, of the call `application` makes, reporting a bound its arguments fail at the literal items
 * that fail it, where any do (misfits/refused-items.ts), else over the call.
 */
function explainingItems(
  context: BodyContext,
  request: CallApplication,
  application: Application,
  site: UseSite,
): UseSite {
  let explained: boolean | undefined;
  return {
    ...site,
    report: (diagnosticAt) => {
      explained ??= [...request.arguments.entries()]
        .map(([index, { node }]) => {
          const slot = application.slots.get(index);
          return (
            node !== undefined &&
            slot !== undefined &&
            explainedItems(context, node, slot.type, application)
          );
        })
        .includes(true);
      if (!explained) {
        site.report(diagnosticAt);
      }
    },
  };
}

/**
 * Completes the call `application` makes once its inference is settled: instantiated with its
 * constraints met, and its arguments fitted; undefined after reporting why it can't be made.
 */
export function completeCall(
  context: BodyContext,
  request: CallApplication,
  application: Application,
): AppliedCall | undefined {
  const { checker } = context;
  // A closure capturing what its parameter can't send leaves what it gives unknown too: that is
  // the mistake, so it is reported instead (§6.4, §17.1).
  let unsendable = false;
  for (const [index, { node }] of request.arguments.entries()) {
    const slot = application.slots.get(index);
    if (node !== undefined && slot !== undefined && explainedCaptures(context, node, slot.type)) {
      unsendable = true;
    }
  }
  if (unsendable) {
    return undefined;
  }
  const site = bodySite(context, request.node, request.span);
  const instantiation = instantiate(
    explainingItems(context, request, application, site),
    application,
  );
  if (instantiation === undefined) {
    return undefined;
  }
  const { candidate } = application;
  const inferred = candidate.requirement?.inferred;
  const closed =
    inferred === undefined
      ? { kind: 'throughTrait' as const, candidate, instantiation }
      : closedTraitCall(site, candidate, inferred, instantiation);
  if (closed?.kind === 'declared') {
    return applyCall(context, { ...request, candidates: [directFunction(closed.declaration)] });
  }
  if (closed === undefined) {
    return undefined;
  }
  const settled = withSolvedTypes(request.arguments, (type) => application.inference.solved(type));
  const filled = filledTypes(
    checker.typeRules,
    application,
    instantiation.substitution,
    settled.length,
  );
  fitArguments(context, settled, filled);
  hintLiteralsSettledOnBound(context, request, application);
  recordArgumentKeys(context, settled, { application, instantiation });
  return {
    application: { ...application, candidate: closed.candidate },
    instantiation: closed.instantiation,
    filled,
    result: substitute(
      application.signature.result(),
      instantiation.substitution,
      checker.typeRules,
    ),
  };
}

/** What a call several candidates take alike reports: several traits of a union, or ambiguity. */
function ambiguity(
  checker: CheckerContext,
  request: CallApplication,
  tied: readonly Application[],
): Diagnostic<AnchoredSpan> {
  if (blockAritiesDiffer(request, tied)) {
    return checkerDiagnostics.blockArities(request.span, request.name);
  }
  const origins = tied.flatMap(({ candidate }) => traitCallOriginOf(candidate) ?? []);
  const [first] = origins;
  if (first === undefined || origins.length < tied.length) {
    const list = argumentListText(request.arguments);
    return checkerDiagnostics.ambiguousCall(request.span, request.name, list);
  }
  const traits = origins.map(({ through, on }) =>
    traitNameOf(traitMetBy(through, on, checker.typeRules).trait),
  );
  return checkerDiagnostics.severalTraits(request.span, request.name, typeText(first.on), traits);
}

/**
 * Whether `request` gives a block (§6.5) that the `tied` candidates take as callbacks of different
 * arities, which only its declared parameters could tell apart.
 */
function blockAritiesDiffer(request: CallApplication, tied: readonly Application[]): boolean {
  const index = endsInTrailingLambda(request.node) ? request.arguments.length - 1 : -1;
  const block = request.arguments[index]?.node;
  if (block?.kind !== 'Lambda' || !isBlockLambda(block)) {
    return false;
  }
  const arities = tied.map(
    ({ slots }) => expectedFunction(slots.get(index)?.type)?.parameters.length,
  );
  return new Set(arities).size > 1;
}

/** Whether `type` holds what a local's uses still decide (proposal 21, Rule 3). */
function holdsOpen(context: BodyContext, type: Type | undefined): boolean {
  return type !== undefined && context.locals.holdsOpen(type);
}

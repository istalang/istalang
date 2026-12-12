/**
 * Calling a function value (§6.4) uses the signature of its type. Its
 * type says everything: there is one function to call, so nothing is chosen, but its arguments are
 * judged, reported and fitted as a chosen function's are (resolution/calls/resolve/index.ts), as
 * one signature with no type parameters, so every argument rule has one home.
 *
 * - Calling an async function value starts it and yields its future, `Future<R>` for an
 *   `async fn(…) -> R`, as calling a declared async function does (§6.1).
 * - Type arguments can't be given: a function value is one instance, never generic. Its parameters
 *   are known before its arguments are checked, so each argument by position is checked against
 *   its parameter's type, as a variant's (`valueParameterTypes`).
 * - Its type names no parameters, so its call gives every argument by position, with no name;
 *   a spread only fills a pack its type ends in (§6.1, §8.1).
 * - An argument still open in the call's constraint scope (wiring/body/scopes/constraint-scope.ts)
 *   is matched in it, so `f(id(1))` bounds `id`'s variable by `f`'s parameter; the call then joins
 *   the scope, and is fitted, or reported, once it settles, with every type as it settled.
 */

import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { qualifiedPath } from '../../../../syntax/expressions/access/index.ts';
import type { Call } from '../../../../syntax/expressions/calls/index.ts';
import {
  calledName,
  endsInShortForm,
  endsInTrailingLambda,
  writtenArgumentsOf,
} from '../../../../syntax/expressions/calls/readings.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { Identifier, NodeOf } from '../../../../syntax/tree/node.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { ValueCallRecord } from '../../../contexts/body/unit-records.ts';
import type { Pass, Passes, PassRecords, PassTable } from '../../../contexts/passes/passes.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import {
  filledTypes,
  fitArguments,
  passedViews,
  withSolvedTypes,
} from '../../../resolution/applying/argument-fit.ts';
import { checkCallKind } from '../../../resolution/applying/call-kinds.ts';
import { checkReferencedPlaces } from '../../../resolution/calls/places.ts';
import { explain } from '../../../resolution/calls/resolve/explanations.ts';
import {
  appliedArgumentOf,
  type WrittenArgument,
  type WrittenCall,
} from '../../../resolution/calls/resolve/index.ts';
import { type Taken, takenBy } from '../../../resolution/choosing/binding/applicability.ts';
import { bindArguments, takesTrailing } from '../../../resolution/choosing/binding/binding.ts';
import type {
  Inapplicability,
  Takes,
} from '../../../resolution/choosing/binding/call-arguments.ts';
import type { Binding } from '../../../surface/calls/call-bindings.ts';
import type { ValueCallMade } from '../../../surface/calls/call-walks.ts';
import type { Inference } from '../../../types/inference/infer.ts';
import { noSubstitution } from '../../../types/parts/substitution.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { packRestSlot } from '../../../types/type/functions/function-types.ts';
import { plainValue } from '../../../types/type/functions/passing.ts';
import type { FunctionType, Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { insideOptional } from '../access/inside-optional.ts';
import { stoppedOperation } from '../stopped-operations.ts';

import { callStruct } from './callable-structs.ts';

/**
 * The type each argument of a call of a value of `callee`'s type is known to take before it is
 * checked: its parameter's, by position. None where only judging the call can say what goes where:
 * `callee` isn't a function type, type arguments are written, the arguments don't match its
 * parameters one to one (a named argument, a spread, too few or too many), or an argument passes
 * by `&` where its parameter doesn't, or the reverse.
 */
export function valueParameterTypes(
  callee: Type | undefined,
  call: Call,
  typeArguments: readonly Type[] | undefined,
): readonly (Type | undefined)[] {
  if (callee?.kind !== 'function' || typeArguments !== undefined) {
    return [];
  }
  const { parameters } = callee;
  // A trailing lambda is the last positional argument, where the value takes one (§6.5).
  if (call.trailing !== undefined && !takesTrailing(valueSlotsOf(callee))) {
    return [];
  }
  const written = writtenArgumentsOf(call);
  const matches =
    (callee.pack === undefined
      ? written.length === parameters.length
      : written.length >= parameters.length) &&
    written.every(
      (argument, index) =>
        argument.kind !== 'NamedArgument' &&
        argument.kind !== 'Spread' &&
        (argument.kind === 'Reference') === (parameters[index]?.passing.kind === 'reference'),
    );
  return matches ? parameters.map((parameter) => parameter.type) : [];
}

/** The calls of function values in one body, recorded as each is checked. */
export class ValueCalls implements ValueCallRecord {
  readonly #calls: PassTable<Call, ValueCallMade>;
  readonly #localReads = new Map<Identifier, FunctionDeclaration>();

  constructor(passes: Passes) {
    this.#calls = passes.table();
  }

  record(node: Call): void {
    this.#calls.set(node, { binding: undefined });
  }

  bind(node: Call, binding: Binding): void {
    this.#calls.set(node, { binding });
  }

  has(node: Call): boolean {
    return this.#calls.has(node);
  }

  readLocal(name: Identifier, declaration: FunctionDeclaration): void {
    this.#localReads.set(name, declaration);
  }

  /** A bare callee warns at the bound call. Other readings of the function acquire a value. */
  *localUses(): Iterable<readonly [NodeOf<string>, FunctionDeclaration]> {
    if (this.#localReads.size === 0) {
      return;
    }
    const values = new Map(this.#localReads);
    for (const [site, made] of this.#calls.entries()) {
      const callee = calledName(site);
      if (callee.kind === 'Identifier') {
        const local = this.#localReads.get(callee);
        values.delete(callee);
        if (local !== undefined && made.binding !== undefined) {
          yield [site, local];
        }
      }
    }
    yield* values;
  }

  /** The calls as `pass` sees them. */
  at(pass: Pass): PassRecords<Call, ValueCallMade> {
    return this.#calls.at(pass);
  }
}

/** A call of `callee`, whose type, if already checked, is `calleeType`. */
export function checkValueCall(
  context: BodyContext,
  call: WrittenCall,
  callee: Expression,
  calleeType: Type = context.expression(callee),
): Type {
  const stopped = stoppedOperation(context, call.node, [{ node: callee, type: calleeType }]);
  if (stopped !== undefined) {
    return stopped;
  }
  const invoked = callStruct(context, call, callee, calleeType);
  if (invoked !== undefined) {
    return invoked;
  }
  context.valueCalls.record(call.node);
  if (calleeType.kind === 'function') {
    checkCallKind(context, {
      at: call.node.span,
      frame: context.functions.current,
      calleeKind: calleeType.mark,
      callee: valueNamed(callee),
    });
  } else {
    context.report(
      insideOptional(callee.span, calleeType, '(') ??
        notFunctionReport(call.node, callee, calleeType),
    );
    return errorType;
  }
  const { node, written, typeArguments } = call;
  if (written.some(({ type }) => type?.kind === 'error')) {
    return errorType;
  }
  const unpositional = written.find(
    ({ name, isSpread }) =>
      name !== undefined || (isSpread === true && calleeType.pack === undefined),
  );
  if (unpositional !== undefined) {
    const form = unpositional.isSpread === true ? 'spread' : 'named argument';
    context.report(checkerDiagnostics.valueCallArgument(unpositional.node.span, form));
    return errorType;
  }
  return applyValueCall(context, {
    node,
    name: callee.kind === 'Identifier' ? callee.text : typeText(calleeType),
    written,
    typeArguments,
    takes: { typeParameters: [], parameters: valueSlotsOf(calleeType) },
    callee: calleeType,
    type: calleeType.result,
  });
}

/** A function value's call whose arguments can be judged: what judging and completing it read. */
interface MadeValueCall {
  readonly node: Call;
  /** The callee's name, or its type, as reports name the call. */
  readonly name: string;
  readonly written: readonly WrittenArgument[];
  readonly typeArguments: readonly Type[] | undefined;
  /** Its type as a signature with no type parameters, its pack a rest parameter. */
  readonly takes: Takes;
  readonly callee: FunctionType;
  /** What the call gives. */
  readonly type: Type;
}

/**
 * Judges `call`'s arguments and fits them: at once when none is open in the current scope; else
 * matched in it, the call joining it, fitted or reported once it settles, with every type as it
 * settled.
 */
function applyValueCall(context: BodyContext, call: MadeValueCall): Type {
  const { written } = call;
  const scope = context.scopes.root;
  if (scope === undefined || !written.some(({ type }) => context.scopes.holds(type))) {
    return completeValueCall(context, call, written, takenFor(context, call, written)) ?? errorType;
  }
  const taken = takenFor(context, call, written, scope);
  if ('inference' in taken) {
    context.scopes.commit(taken.inference);
  } else {
    context.scopes.abandon(written.map(({ type }) => type));
  }
  context.scopes.whenSolved((solved) => {
    const settled = withSolvedTypes(written, solved);
    completeValueCall(
      context,
      call,
      settled,
      'inference' in taken ? taken : takenFor(context, call, settled),
    );
  });
  return 'inference' in taken ? call.type : errorType;
}

/** How `call` takes `given`, its candidates' systems copies of `scope`'s, if given. */
function takenFor(
  context: BodyContext,
  call: MadeValueCall,
  given: readonly WrittenArgument[],
  scope?: Inference,
): Taken | Inapplicability {
  return takenBy(context.checker, call.takes, {
    callArguments: given.map(appliedArgumentOf),
    endsInTrailing: endsInTrailingLambda(call.node),
    written: call.typeArguments,
    binder: bindArguments,
    scope,
  });
}

/**
 * Fits `given` to `call`'s parameters as `taken` found them, and checks the places they pass:
 * `call`'s type; undefined after reporting why `taken` refused them.
 */
function completeValueCall(
  context: BodyContext,
  call: MadeValueCall,
  given: readonly WrittenArgument[],
  taken: Taken | Inapplicability,
): Type | undefined {
  const { node, name, typeArguments, callee } = call;
  if (!('inference' in taken)) {
    explain(context, { site: node, name, arguments: given, typeArguments }, taken);
    return undefined;
  }
  const { typeRules } = context.checker;
  const viewed = passedViews(context, given.map(appliedArgumentOf), taken);
  fitArguments(context, viewed, filledTypes(typeRules, taken, noSubstitution, given.length));
  checkReferencedPlaces(context, given, {
    name,
    // A function value is async wherever its call gives a future: its type is all that is known.
    isAsync: context.checker.fitting.awaitedOf(callee.result)?.value !== undefined,
    slots: given.map((_, index) => taken.slots.get(index) ?? { passing: plainValue }),
  });
  context.valueCalls.bind(node, taken.binding);
  return call.type;
}

/** How a message names the function value a call calls. */
function valueNamed(callee: Expression): string {
  return callee.kind === 'Identifier' ? `'${callee.text}'` : 'a function value';
}

/**
 * Why a callee of `calleeType` can't be called: no function; or, before the short form of a
 * trailing lambda, the comma likely missing after it (§6.5), as after a function taking none.
 */
function notFunctionReport(node: Call, callee: Expression, calleeType: Type) {
  const text = calleeText(callee);
  return endsInShortForm(node) && text !== undefined
    ? checkerDiagnostics.missingComma(callee.span, text)
    : checkerDiagnostics.notFunction(callee.span, typeText(calleeType));
}

/** How a callee named by a path reads, `a` or `m.a`; undefined for any other. */
function calleeText(callee: Expression): string | undefined {
  return qualifiedPath(callee)
    ?.map(({ text }) => text)
    .join('.');
}

/** The slots a function value's type takes its arguments in: by position, unnamed, its pack last. */
function valueSlotsOf({ parameters, pack }: FunctionType) {
  const unnamed = { name: undefined, isReceiver: false, hasDefault: false };
  const fixed = parameters.map((slot) => ({ ...slot, ...unnamed, rest: undefined }));
  const packed =
    pack === undefined ? [] : [{ type: pack, passing: plainValue, ...unnamed, rest: packRestSlot }];
  return [...fixed, ...packed];
}

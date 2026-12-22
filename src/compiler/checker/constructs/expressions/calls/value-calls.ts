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
 * - An argument still open in the call's constraint scope
 *   (wiring/body/scopes/constraint-scope/index.ts) is matched in it, so `f(id(1))` bounds `id`'s
 *   variable by `f`'s parameter; the call then joins the scope, and is fitted, or reported, once it
 *   settles, with every type as it settled.
 * - A call of a local `fn` by its name is a direct call, though its name holds a value (§6.1): it
 *   fills the function's own context, which a provisional pass may read as still inferred, and what
 *   that needs is needed where the call is, as a declared function's call does.
 */

import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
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
import { readingOf } from '../../../contexts/body/pass-records.ts';
import type { ValueCallRecord } from '../../../contexts/body/unit-records.ts';
import type { Pass, Passes, PassRecords, PassTable } from '../../../contexts/passes/passes.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import {
  filledTypes,
  fitArguments,
  passedViews,
  withSolvedTypes,
} from '../../../resolution/applying/argument-fit.ts';
import { checkCallMark } from '../../../resolution/applying/call-marks.ts';
import { captureProviders, fillContext } from '../../../resolution/applying/context-provisions.ts';
import { explain } from '../../../resolution/calls/resolve/explanations.ts';
import {
  abandonUnmade,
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
import {
  readContext,
  type SignatureContext,
  signatureContext,
} from '../../../resolution/choosing/binding/signature-contexts.ts';
import type { Binding } from '../../../surface/calls/call-bindings.ts';
import type { ValueCallMade } from '../../../surface/calls/call-walks.ts';
import type { DeclaredContext } from '../../../surface/declared/parameters.ts';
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
    for (const [site, made] of this.#calls.entries()) {
      const local = this.localCalled(site);
      if (local !== undefined && made.binding !== undefined) {
        yield [site, local];
      }
    }
    yield* this.localValues();
  }

  /** The local functions the body reads as values, by the name reading each, called by none. */
  localValues(): ReadonlyMap<Identifier, FunctionDeclaration> {
    const values = new Map(this.#localReads);
    for (const [site] of values.size === 0 ? [] : this.#calls.entries()) {
      const callee = calledName(site);
      if (callee.kind === 'Identifier') {
        values.delete(callee);
      }
    }
    return values;
  }

  localCalled(node: Call): FunctionDeclaration | undefined {
    const callee = calledName(node);
    return callee.kind === 'Identifier' ? this.#localReads.get(callee) : undefined;
  }

  /** The calls as `pass` sees them. */
  at(pass: Pass): PassRecords<Call, ValueCallMade> {
    return this.#calls.at(pass);
  }
}

/** A call of `callee`, a function value whose type, read before the arguments, is `calleeType`. */
export function checkValueCall(
  context: BodyContext,
  call: WrittenCall,
  callee: Expression,
  calleeType: Type,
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
    checkCallMark(context, {
      at: call.node.span,
      frame: context.functions.current,
      calleeMark: calleeType.mark,
      callee: valueNamed(callee),
    });
    captureProviders(context, [valueContextOf(calleeType.context)]);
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
  // A struct spread fills the context (binding.ts); any other spread only a pack.
  const unpositional = written.find(
    ({ name, isSpread, spreadsStruct }) =>
      name !== undefined ||
      (isSpread === true && spreadsStruct !== true && calleeType.pack === undefined),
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
    takes: {
      typeParameters: [],
      parameters: valueSlotsOf(calleeType),
      context: takenContext(context, call.node, calleeType),
    },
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
  if (!('inference' in taken)) {
    reportRefused(context, call, taken);
    return errorType;
  }
  context.scopes.commit(taken.inference);
  context.scopes.whenSolved((solved) => {
    completeValueCall(context, call, withSolvedTypes(written, solved), taken);
  });
  return call.type;
}

/**
 * A call `refused` arguments its scope still infers: what they would have bounded gets the error
 * type, and once the scope is solved they are taken again as they settled, which reports why they
 * are refused. A refusal no error they met explains (`abandonUnmade`) is the call's own to report:
 * taken as they settled, as they are where they settled to the error type by this abandoning, they
 * report why they were refused as they stood open.
 */
function reportRefused(context: BodyContext, call: MadeValueCall, refused: Inapplicability): void {
  const { node, name, typeArguments, written } = call;
  const explained = abandonUnmade(
    context,
    written.map(({ type }) => type),
  );
  context.scopes.whenSolved((solved) => {
    const settled = withSolvedTypes(written, solved);
    const taken = takenFor(context, call, settled);
    if ('inference' in taken && !explained) {
      explain(context, { site: node, name, arguments: written, typeArguments }, refused);
    } else {
      completeValueCall(context, call, settled, taken);
    }
  });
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
    contextReading: readingOf(context.provisional),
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
  const { node, name, typeArguments } = call;
  if (!('inference' in taken)) {
    explain(context, { site: node, name, arguments: given, typeArguments }, taken);
    return undefined;
  }
  const { typeRules } = context.checker;
  const viewed = passedViews(context, given.map(appliedArgumentOf), taken);
  fitArguments(context, viewed, filledTypes(typeRules, taken, noSubstitution, given.length));
  context.valueCalls.bind(node, taken.binding);
  const local = context.valueCalls.localCalled(node);
  fillContext(context, {
    site: node,
    span: node.span,
    callee: valueNamed(calledName(node)),
    through: local === undefined ? 'value' : 'direct',
    needed: readContext(call.takes.context, readingOf(context.provisional)),
    inferred: local && { callee: local, substitution: noSubstitution },
    binding: taken.binding,
    argumentOf: (argument) => given[argument],
  });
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
  return endsInShortForm(node)
    ? checkerDiagnostics.missingComma(callee.span)
    : checkerDiagnostics.notFunction(callee.span, typeText(calleeType));
}

/** The slots a function value's type takes its arguments in: by position, unnamed, its pack last. */
function valueSlotsOf({ parameters, pack }: FunctionType) {
  const unnamed = { name: undefined, isReceiver: false, hasDefault: false };
  const fixed = parameters.map((slot) => ({ ...slot, ...unnamed, rest: undefined }));
  const packed =
    pack === undefined ? [] : [{ type: pack, passing: plainValue, ...unnamed, rest: packRestSlot }];
  return [...fixed, ...packed];
}

/** The context `type`, one a function value's type takes, written in that type. */
function valueContextOf(type: Type | undefined): DeclaredContext | undefined {
  return type && { kind: 'written', type };
}

/**
 * The context a call by `node` of a value of `type` takes: a local function's called by its name,
 * as a signature's (the banner); else the one its type says.
 */
function takenContext(
  { checker, valueCalls }: BodyContext,
  node: Call,
  type: FunctionType,
): SignatureContext | undefined {
  const local = valueCalls.localCalled(node);
  return local === undefined
    ? knownContext(type.context)
    : signatureContext(checker, local, noSubstitution);
}

/** A context known whole, `type`, one a function value's type takes: either reading is it. */
function knownContext(type: Type | undefined): SignatureContext | undefined {
  const declared = valueContextOf(type);
  return declared && { declared, solved: () => type };
}

/**
 * What each operation of the flow IR does to the analysis's state (design.md §5.2), by kind.
 *
 * - **Only tracked values are followed** (`isTracked`, facts.ts says which): every cycle the
 *   analysis reports passes through such values only.
 * - **A copy** relates its target as its source; assigning a captured `let` also writes its cell,
 *   a heap write like any (design.md §2), and declaring one makes the cell.
 * - **A read** of a variable's or path's part reads that path, so reading it again names one value
 *   (state/nodes.ts); a read of any other value reaches what it reaches. A field a trait requires
 *   is read as the getter's call it may be (§8.2).
 * - **A closure** is analysed as its own function, once; it holds what it captures, which escapes,
 *   since the closure may be called by code nobody sees, and its requirements are checked for any
 *   values of its inputs' types where it is made (design.md §5.5). So are a function's named as a
 *   value, which nothing it captures holds.
 * - **An `await`'s own `onAwait`** is a call like any, of the awaitable's own `onAwait`, a user's
 *   or a generic's among them; it isn't given the wait's case, which holds nothing past the wait
 *   (design.md §3), so a `Future`'s keeping of it relates nothing.
 * - **The std's cursors** (`iterate`) give the items of what they iterate, and run nothing else:
 *   each is a closure of the std reading its own value, which a summary can't say of a function
 *   it gives back (design.md §5.6).
 */

import { type HandlersBy, handlerBy } from '../../../../../foundation/structures/kind-table.ts';
import type { Operation, OperationOf, Part, Place } from '../../../surface/flow/flow-ir.ts';
import { lettingGoOf } from '../../../surface/flow/releases.ts';
import { traitAsAny } from '../../../types/parts/substitution.ts';
import { isComputed } from '../../../types/type/computed-types.ts';
import type { Type } from '../../../types/type/index.ts';
import { argumentPassing } from '../../flow/passed-places.ts';
import { copiedTypes } from '../summaries/dispatch.ts';
import type { BodyAnalysis } from './body.ts';
import { endLends, openLentAtWait } from './calls/call-items.ts';
import { invokedParameter, invokedWitness, witnessCalled } from './calls/callbacks/invocations.ts';
import { applySummary, unknownCall } from './calls/calls.ts';
import { calledAs } from './calls/composition.ts';
import { dispatchedCall } from './calls/dispatched.ts';
import { giveValue, readGivenPart, withDefaults } from './calls/given.ts';
import { type LendingCallee, noteLends } from './calls/lends.ts';
import { type GivenArgument, unseenGiven } from './calls/unseen-given.ts';
import { checkEscapingCalls, putIntoAny, requiredEscaping } from './calls/witness-checks.ts';
import { captureClosure, writeCell } from './captures.ts';
import { noteDisposalOpening, noteReplacedOpening } from './copy-openings/state-openings.ts';
import {
  type At,
  closureBindings,
  functionBindings,
  nodesGiven,
  parameterBindings,
} from './state/bindings.ts';
import type { FlowState } from './state/flow-state/facts.ts';
import { materialize, readByKind } from './state/flow-state/index.ts';
import type { NodeId } from './state/node-numbering.ts';
import { carryPaths, partReadKindOf } from './state/paths.ts';
import { placeHolds, placeNodeOf, placeTarget } from './state/places.ts';
import { changeValue, madeOfParts } from './state/value-change.ts';

const handlers: HandlersBy<'op', At, Operation, [], void> = {
  compute: (at, { into }) => fresh(at, into),
  unknown: (at, { into }) => fresh(at, into),
  copy: (at, operation) => {
    convertedIntoAny(at, operation);
    const { into, from, fit } = operation;
    if (at.analysis.nodes.flow.values[into]?.kind === 'variable') {
      // A reassignment lets go of the value the variable held, `from` handed into it.
      if (at.state.reach.isLive(into) && at.analysis.nodes.reachesDisposable(into)) {
        noteDisposalOpening(at, { handedOn: (value) => value === from, letting: [] });
      }
      assigned(at, operation);
    }
    changeValue(at, into, { kind: 'copy', from, fit });
  },
  read: (at, operation) => {
    const { analysis, state } = at;
    const { into, from, part } = operation;
    if (part.kind === 'required') {
      requiredRead(at, operation, part);
      return;
    }
    if (!analysis.nodes.isTracked(into)) {
      return;
    }
    const gives = part.kind === 'given' ? state.gives.get(from) : undefined;
    if (!state.reach.isLive(from)) {
      state.reach.fresh(into);
    } else if (gives === undefined) {
      readOf(at, operation);
    } else {
      giveValue(at, into, gives);
    }
  },
  write: ({ analysis, state }, { place, value, site }) => {
    // A write replacing a part lets go of what the part held, the value written handed into it,
    // unless another holder still holds that, which the demands decide (../../copies/).
    if (!appends(place) && analysis.nodes.reachesDisposable(value)) {
      replacedOpening({ analysis, state }, place, value);
    }
    analysis.context.policy.written({ analysis, state }, place, value);
    if (!(state.reach.isLive(value) && analysis.nodes.isTracked(value))) {
      return;
    }
    const target = placeTarget(analysis, state, place);
    const { owner } = target;
    if (owner.kind === 'heap') {
      analysis.write(state, owner.holder, value, site);
      placeHolds({ analysis, state }, owner.holder, target.value, value);
      return;
    }
    const type = analysis.nodes.typeOf(owner.variable);
    if (owner.kind === 'reference' && type !== undefined) {
      analysis.lift(state, owner.variable, value, {
        holderType: type,
        kind: 'reach',
        origin: 'write',
        lands: 'place',
      });
    }
    changeValue({ analysis, state }, owner.variable, { kind: 'mutation', from: value });
  },
  make: (at, operation) => {
    const { analysis, state } = at;
    const { into, made, parts } = operation;
    madeOfParts(state, operation);
    if (made.kind === 'closure') {
      for (const conversion of captureClosure(at, operation, made.function)) {
        putIntoAny(at, conversion, operation.site);
      }
      return;
    }
    if (made.kind === 'function') {
      checkEscapingCalls(at, [made.call], operation.site, 'closure');
      if (made.call.kind === 'function') {
        state.callees.set(into, { kind: 'function', call: made.call });
      }
    }
    if (!analysis.nodes.isTracked(into)) {
      return;
    }
    state.reach.fresh(into);
    for (const [index, part] of parts.entries()) {
      if (state.reach.isLive(part)) {
        analysis.context.policy.madePart(at, made, { into, part, index });
      }
    }
    if (made.kind === 'struct' || made.kind === 'tuple') {
      madeParts(at, operation);
    }
  },
  call: (at, operation) => {
    const { into, call, role, arguments: args, site } = operation;
    const { analysis } = at;
    noteLends(at, operation, {
      summary: call.kind === 'function' ? analysis.context.calleeSummary(call) : undefined,
    });
    if (call.kind === 'requirement') {
      const witness = witnessCalled(call);
      if (witness !== undefined) {
        invokedWitness(at, operation, { call, witness });
        return;
      }
      const witnesses = analysis.context.witnessesOf(call);
      if (witnesses === undefined) {
        // Code this body can't see; the witnesses a call gives are checked by types
        // (calls/calls.ts), and a `confined` requirement's reach only what they are given.
        const given = unseenGiven(at, undefined, givenArguments(at, operation));
        unknownCall(at, into, { ...given, confined: call.function.isConfined });
        if (analysis.recording) {
          requiredEscaping(at, call, site);
        }
      } else {
        dispatchedCall(at, operation, call, witnesses);
      }
      return;
    }
    const summary = analysis.context.calleeSummary(call);
    if (summary === undefined) {
      unknownCall(at, into, unseenGiven(at, undefined, givenArguments(at, operation)));
      return;
    }
    const bindings = withDefaults(at, operation, functionBindings(at, call, args));
    applySummary(at, { site, into, ...calledAs(call) }, summary, bindings);
    if (role === 'iterate' && analysis.context.readsWhatItIterates(call.function)) {
      cursorOver(at, into, nodesGiven(at, args));
    }
  },
  callValue: (at, operation) => {
    const { into, callee, arguments: args, site } = operation;
    const { analysis, state } = at;
    const known = state.callees.get(callee);
    noteLends(at, operation, lendingCalleeOf(at, known, callee));
    if (known?.kind === 'items') {
      if (analysis.nodes.isTracked(into)) {
        state.reach.fresh(into);
        analysis.context.policy.itemRead(at, into, { cursor: callee, iterated: known.iterated });
      }
    } else if (known?.kind === 'closure') {
      const made = { site, into, instance: { kind: 'body' }, isAsync: known.isAsync } as const;
      applySummary(at, made, known.summary, closureBindings(at, known, callee, args));
    } else if (known?.kind === 'function') {
      const summary = analysis.context.calleeSummary(known.call);
      if (summary === undefined) {
        unknownValueCall(at, operation);
      } else {
        const made = { site, into, ...calledAs(known.call) };
        applySummary(at, made, summary, parameterBindings(at, args));
      }
    } else if (known?.kind === 'parameter') {
      invokedParameter(at, operation, known.index);
    } else {
      unknownValueCall(at, operation, analysis.calledInput(state, callee) === undefined);
    }
  },
  suspend: (at) => {
    openLentAtWait(at);
    at.analysis.runUnseen(at.state);
  },
  release: ({ analysis, state }, release) => {
    const { values } = release;
    if (values.some((value) => analysis.nodes.reachesDisposable(value))) {
      noteDisposalOpening(
        { analysis, state },
        { handedOn: () => false, letting: lettingGoOf(release) },
      );
    }
    for (const value of values) {
      analysis.release(state, value);
    }
  },
};

/** What a call of the function value `callee`, known as `known`, runs, as far as its lends go. */
function lendingCalleeOf(
  at: At,
  known: ReturnType<At['state']['callees']['get']>,
  callee: NodeId,
): LendingCallee {
  if (known?.kind === 'closure') {
    return { summary: known.summary };
  }
  if (known?.kind === 'function') {
    return { summary: at.analysis.context.calleeSummary(known.call) };
  }
  return { invoked: at.analysis.functionInputOf(at.state, callee) };
}

/**
 * A value put into an `any`: code nobody sees may call its witnesses, with any values of their
 * parameters' types, so each is checked where the value is put in (dispatch.ts).
 */
function convertedIntoAny(at: At, operation: OperationOf<'copy'>): void {
  const { analysis } = at;
  const types = copiedTypes(analysis.nodes.flow, operation);
  if (analysis.recording && types !== undefined) {
    for (const conversion of analysis.context.conversionsOf(types)) {
      putIntoAny(at, conversion, operation.site);
    }
  }
}

/**
 * `cursor`, a native `iterate`'s, holds what it was given to iterate, which the calls of it read
 * an item of each (`KnownFunction`): the iterated value may end before the loop does.
 */
function cursorOver({ state }: At, cursor: NodeId, iterated: readonly NodeId[]): void {
  state.callees.set(cursor, { kind: 'items', iterated });
  if (state.reach.isLive(cursor)) {
    for (const each of iterated.filter((node) => state.reach.isLive(node))) {
      state.reach.hold(cursor, each);
    }
  }
}

/** Runs `operation` on `state`, then ends the temporaries it used last. */
export function runOperation(analysis: BodyAnalysis, state: FlowState, operation: Operation): void {
  const at = { analysis, state };
  // A value an operation gives is made here only where a copy or a make says so.
  if ('into' in operation) {
    state.madeHere.delete(operation.into);
  }
  handlerBy('op', handlers, operation)(at, operation);
  endLends(state, operation);
  analysis.context.policy.origins(at, operation);
  // A value a future settles with is read where the future is awaited: it lives till then, a
  // temporary and a default a call left out alike; a default ends with its call otherwise.
  const given = new Set(
    [...state.gives.values()].flatMap(({ relations }) => relations.map(({ node }) => node)),
  );
  for (const value of analysis.nodes.defaults()) {
    if (state.reach.isLive(value) && !given.has(value)) {
      state.reach.kill(value);
    }
  }
  for (const ended of analysis.nodes.endingAfter(operation)) {
    if (!given.has(ended)) {
      analysis.release(state, ended);
    }
  }
}

/** A value computed afresh, holding nothing it was computed from. */
function fresh({ analysis, state }: At, into: NodeId): void {
  if (analysis.nodes.isTracked(into)) {
    state.reach.fresh(into);
  }
}

/**
 * A variable assigned or declared: a captured `let`'s cell written, or made where it is declared,
 * and the variable a copy of its value.
 */
function assigned({ analysis, state }: At, { into, from, site }: OperationOf<'copy'>): void {
  const { nodes } = analysis;
  const placeType = nodes.typeOf(into);
  if (analysis.references.has(into) && placeType !== undefined && state.reach.isLive(from)) {
    // A reference parameter assigned whole is its caller's place written.
    analysis.lift(state, into, from, {
      holderType: placeType,
      kind: 'reach',
      origin: 'write',
      lands: 'place',
    });
  }
  writeCell({ analysis, state }, into, from, site);
}

/**
 * A read of a field a trait requires, which the value's own type may meet with a getter (§8.2):
 * the call it may be, of code this body doesn't see, given the value read. The getters themselves
 * are checked as the witnesses they are: by the call instantiating this function, where a value
 * goes into an `any`, and here, as its value put into the trait's `any`, on a computed type, whose
 * getter only an instantiation names (as `requiredEscaping` checks a call on one).
 */
function requiredRead(
  at: At,
  { into, from, site }: OperationOf<'read'>,
  { on, required }: Extract<Part, { readonly kind: 'required' }>,
): void {
  const read = { nodes: nodesGiven(at, [{ kind: 'value', value: from }]), passing: undefined };
  unknownCall(at, into, unseenGiven(at, undefined, [read]));
  if (at.analysis.recording && isComputed(on)) {
    putIntoAny(at, { to: traitAsAny(required.traitBound, on), member: on }, site);
  }
}

/** A part read: of the path a variable's or path's value names, else of the value read. */
function readOf(at: At, { into, from, part }: OperationOf<'read'>): void {
  const { analysis, state } = at;
  if (readGivenPart(at, { into, from, part })) {
    return;
  }
  const kind = partReadKindOf(part, analysis.context.facts.grain);
  const root = analysis.canonOf(state, from);
  const type = analysis.nodes.typeOf(into);
  if (root !== undefined && type !== undefined && state.reach.isLive(root)) {
    const path = analysis.nodes.path(root, part, type);
    if (state.reach.isLive(path) || materialize(analysis.nodes, state, path)) {
      state.reach.copy(into, path);
      state.canon.set(into, path);
      return;
    }
  }
  state.reach.fresh(into);
  readByKind(state.reach, kind, { into, from });
}

/**
 * The parts of a value made here, each the path a read of it names, so reading one gives that
 * part, apart from the others (design.md §5.7), with the paths named in it, as a copy of it has.
 */
function madeParts({ analysis, state }: At, { into, made, parts }: OperationOf<'make'>): void {
  const type = analysis.nodes.typeOf(into);
  if (type === undefined || (made.kind !== 'struct' && made.kind !== 'tuple')) {
    return;
  }
  const fields = made.kind === 'struct' ? made.fields : undefined;
  for (const [part, node] of partsMade(type, parts, fields)) {
    const partType = analysis.nodes.typeOf(node);
    if (partType !== undefined && state.reach.isLive(node) && analysis.nodes.isTracked(node)) {
      const path = analysis.nodes.path(into, part, partType);
      state.reach.copy(path, node);
      carryPaths(analysis.nodes, state, path, node);
      state.reach.addAlias(path, into);
    }
  }
}

/**
 * The parts a value made of `parts` (a struct of `type`, each the field `fields` names, or a tuple)
 * has, each as a read names it: a field by its name.
 */
function partsMade(
  type: Type,
  parts: readonly NodeId[],
  fields: readonly (string | undefined)[] | undefined,
): readonly (readonly [Part, NodeId])[] {
  return parts.flatMap((part, index): (readonly [Part, NodeId])[] => {
    if (fields === undefined) {
      return [[{ kind: 'step', step: index }, part]];
    }
    const name = fields[index];
    return name === undefined
      ? []
      : [[{ kind: 'step', step: { kind: 'field', of: type, name } }, part]];
  });
}

/** What `operation` gives code nobody sees: each argument, as the parameter it fills takes it. */
function givenArguments(
  at: At,
  operation: OperationOf<'call'> | OperationOf<'callValue'>,
): readonly GivenArgument[] {
  const { flow } = at.analysis.nodes;
  return operation.arguments.map((argument, position) => ({
    nodes: nodesGiven(at, [argument]),
    passing: argumentPassing(flow, operation, position, at.analysis.context.parametersOf),
  }));
}

/** A call of a function value nobody sees the code of, given the value and its arguments. */
function unknownValueCall(at: At, operation: OperationOf<'callValue'>, unseen = true): void {
  const given = unseenGiven(at, operation.callee, givenArguments(at, operation));
  unknownCall(at, operation.into, given, unseen);
}

/** Whether a write into `place` appends to an array's or a `Map`'s items, replacing nothing. */
function appends(place: Place): boolean {
  return place.path.at(-1)?.part.kind === 'item';
}

/**
 * Notes the disposal a write of `value` replacing what `place` holds may run: past the other holders
 * of the place's old value, which the demands judge.
 */
function replacedOpening(at: At, place: Place, value: NodeId): void {
  const node = placeNodeOf(at, place, (each) => materialize(at.analysis.nodes, at.state, each));
  const root = at.analysis.canonOf(at.state, place.root) ?? place.root;
  if (node === undefined) {
    noteDisposalOpening(at, { handedOn: (each) => each === value, letting: [] });
  } else {
    noteReplacedOpening(at, { node, root, written: value });
  }
}

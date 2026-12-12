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
import { traitAsAny } from '../../../types/parts/substitution.ts';
import { isComputed } from '../../../types/type/computed-types.ts';
import type { Type } from '../../../types/type/index.ts';
import { copiedTypes } from '../summaries/dispatch.ts';
import { type BodyAnalysis, type Holder, placeHolds } from './body.ts';
import {
  applySummary,
  checkEscapingCalls,
  putIntoAny,
  requiredEscaping,
  unknownCall,
} from './calls/calls.ts';
import { directCall } from './calls/direct-call.ts';
import { dispatchedCall } from './calls/dispatched.ts';
import { giveValue } from './calls/given.ts';
import { suppliesInvocation } from './calls/invocation.ts';
import { invokedParameter } from './calls/invocations.ts';
import { captureClosure, writeCell } from './captures.ts';
import { opened, written } from './inputs.ts';
import { type At, closureBindings, nodesGiven, parameterBindings } from './state/bindings.ts';
import { type FlowState, holdItemsOf, materialize, readByKind } from './state/flow-state.ts';
import type { NodeId } from './state/node-numbering.ts';
import { partReadKindOf } from './state/paths.ts';
import { placeTarget } from './state/places.ts';
import { changeValue } from './state/value-change.ts';

const handlers: HandlersBy<'op', At, Operation, [], void> = {
  compute: (at, { into }) => fresh(at, into),
  unknown: (at, { into }) => fresh(at, into),
  copy: (at, operation) => {
    convertedIntoAny(at, operation);
    const { into, from, fit } = operation;
    if (at.analysis.nodes.flow.values[into]?.kind === 'variable') {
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
    if (!analysis.reports) {
      nodeWrite({ analysis, state }, place, value);
    }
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
    if (made.kind === 'closure') {
      for (const conversion of captureClosure(at, operation, made.function)) {
        putIntoAny(at, conversion, operation.site);
      }
      return;
    }
    if (made.kind === 'function') {
      checkEscapingCalls(at, [made.call], operation.site, 'closure');
      if (!analysis.reports && made.call.kind === 'function') {
        state.callees.set(into, { kind: 'function', call: made.call });
      }
    }
    if (!analysis.nodes.isTracked(into)) {
      return;
    }
    state.reach.fresh(into);
    for (const [index, part] of parts.entries()) {
      if (state.reach.isLive(part)) {
        madePart(at, made, { into, part, index });
      }
    }
    if (made.kind === 'struct' || made.kind === 'tuple') {
      madeParts(at, operation);
    }
  },
  call: (at, operation) => {
    const { into, call, role, arguments: args, site } = operation;
    const { analysis } = at;
    if (call.kind === 'requirement') {
      const witnesses = analysis.context.witnessesOf(call);
      if (witnesses === undefined) {
        // Code this body can't see; the witnesses a call gives are checked by types
        // (calls/calls.ts).
        unknownCall(at, into, nodesGiven(at, args));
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
      unknownCall(at, into, nodesGiven(at, args));
      return;
    }
    directCall(at, operation, call, summary);
    if (role === 'iterate' && analysis.context.readsWhatItIterates(call.function)) {
      cursorOver(at, into, nodesGiven(at, args));
    }
  },
  callValue: (at, operation) => {
    const { into, callee, arguments: args, site } = operation;
    const { analysis, state } = at;
    const known = state.callees.get(callee);
    if (known?.kind === 'items') {
      if (analysis.nodes.isTracked(into)) {
        state.reach.fresh(into);
        itemRead(at, into, { cursor: callee, iterated: known.iterated });
      }
    } else if (known?.kind === 'closure') {
      const made = { site, into, callee: undefined, call: undefined, isAsync: known.isAsync };
      applySummary(at, made, known.summary, closureBindings(at, known, callee, args));
    } else if (known?.kind === 'function') {
      const { call } = known;
      const made = {
        site,
        into,
        callee: call.function,
        call,
        isAsync: call.function.qualifiers.async !== undefined,
      };
      const summary = analysis.context.calleeSummary(call);
      if (summary === undefined) {
        unknownCall(at, into, [callee, ...nodesGiven(at, args)]);
      } else {
        applySummary(at, made, summary, parameterBindings(at, args));
      }
    } else if (known?.kind === 'parameter' && !analysis.reports) {
      invokedParameter(at, operation, known.index);
    } else {
      const own = analysis.calledInput(state, callee);
      unknownCall(at, into, [callee, ...nodesGiven(at, args)], own === undefined);
    }
  },
  suspend: ({ analysis, state }) => {
    analysis.runUnseen(state);
  },
  release: ({ analysis, state }, { values }) => {
    for (const value of values) {
      analysis.release(state, value);
    }
  },
};

/**
 * How a value made holds the part at `index`: a handle holds it behind it; at the `nodes` grain an
 * array or `Map` holds its items behind its node, and the items of a collection spread into it; any
 * other value holds it directly.
 */
function madePart(
  { analysis, state }: At,
  made: OperationOf<'make'>['made'],
  { into, part, index }: { readonly into: NodeId; readonly part: NodeId; readonly index: number },
): void {
  const unbounded =
    analysis.context.facts.grain === 'nodes' && (made.kind === 'array' || made.kind === 'map');
  if (made.kind === 'handle' || (unbounded && !made.spreads.includes(index))) {
    state.reach.hold(into, part);
  } else if (unbounded) {
    holdItemsOf(state.reach, into, part);
  } else if (made.kind !== 'function') {
    state.reach.contain(into, part);
  }
}

/**
 * What a write of `value` into `place` does at the `nodes` grain, whatever it writes: behind a
 * node, what it moves out of a handle's field, and the handle's state it writes or the node it
 * opens.
 */
function nodeWrite(at: At, place: Place, value: NodeId): void {
  const { owner } = placeTarget(at.analysis, at.state, place);
  if (owner.kind === 'heap') {
    movedOut(at, place, value);
    heapWritten(at, place, owner.holder);
  }
}

/**
 * What a write replacing a handle's field moves out of it, at the `nodes` grain (proposal 25B,
 * rule 5): the values read out of the field's old value, with no wait between, which the new
 * value doesn't hold. The handle no longer holds them: they move. A wait ends the paths read
 * through a handle, so a value read before one is never moved by a write after it.
 */
function movedOut({ analysis, state }: At, place: Place, value: NodeId): void {
  const root = analysis.canonOf(state, place.root) ?? place.root;
  let field: NodeId | undefined = root;
  for (const { part } of place.path) {
    field = field === undefined ? undefined : analysis.nodes.knownPath(field, part);
  }
  if (field === undefined || field === root || !state.reach.isLive(field)) {
    return;
  }
  const replaced = field;
  const moved = state.reach
    .live()
    .filter(
      (node) =>
        node !== value &&
        state.reach.isReadOutOf(node, replaced) &&
        !state.reach.shares(node, value) &&
        !state.reach.aliases(node, value),
    );
  for (const node of moved) {
    state.reach.moveOut(node, root);
  }
}

/**
 * A write landing behind a node, at the `nodes` grain (node-items.ts): behind a handle it writes
 * that handle's state; into an unbounded node's items it opens that node.
 */
function heapWritten(at: At, place: Place, holder: Holder): void {
  const { grain } = at.analysis.context.facts;
  const last = place.path.findLast(({ part }) => partReadKindOf(part, grain) === 'through');
  if (last?.part.kind === 'behind' || last?.part.kind === 'given') {
    written(at, [holder.node], holder.type);
  } else {
    opened(at, [holder.node], holder.type);
  }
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

/**
 * An item `into` a cursor gives: read through the cursor, which holds what it iterates; at the
 * `nodes` grain, an item read through what it iterates while that lives, since the cursor holds
 * that collection's node, which no item is.
 */
function itemRead(
  { analysis, state }: At,
  into: NodeId,
  { cursor, iterated }: { readonly cursor: NodeId; readonly iterated: readonly NodeId[] },
): void {
  const live = iterated.filter((node) => state.reach.isLive(node));
  if (analysis.reports || live.length === 0) {
    state.reach.readThrough(into, cursor);
    return;
  }
  for (const each of live) {
    state.reach.readThrough(into, each);
  }
}

/** Runs `operation` on `state`, then ends the temporaries it used last. */
export function runOperation(analysis: BodyAnalysis, state: FlowState, operation: Operation): void {
  const at = { analysis, state };
  if (!suppliesInvocation(at, operation)) {
    handlerBy('op', handlers, operation)(at, operation);
  }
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
  unknownCall(at, into, nodesGiven(at, [{ kind: 'value', value: from }]));
  if (at.analysis.recording && isComputed(on)) {
    putIntoAny(at, { to: traitAsAny(required.traitBound, on), member: on }, site);
  }
}

/** A part read: of the path a variable's or path's value names, else of the value read. */
function readOf({ analysis, state }: At, { into, from, part }: OperationOf<'read'>): void {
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
 * part, apart from the others (design.md §5.7).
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

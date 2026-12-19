/**
 * Code the body doesn't see (design.md §5.5): other executions, where the body suspends, and
 * calls of function values it doesn't know. What such code may reach may come to reach each other
 * as the declaration graph allows; what reaches that comes to reach it too; and the paths read
 * through what it may write may change.
 *
 * - **Other executions** may reach anything escaped.
 * - **A call of code nobody sees** reaches only what it is given, the globals, what this body handed
 *   such code before, and what those reach. It relies on each input it doesn't reach sharing nothing
 *   with each it does (a separation, `share`), on the inputs and their parts as given, so a caller
 *   passing two fields of one value checks those fields. Where the body doesn't separate
 *   (`separates` false) such a call may reach anything escaped too: in a closure's body, whose
 *   callers are code nobody sees, and in a function's where relying on separation finds nothing
 *   more (separation.ts).
 * - **A call its caller substitutes** (`substituted`, calls/callbacks/invocations.ts) reaches only
 *   what it is given, and relies on no separation: the caller runs what it passed there, over what
 *   it captured.
 */

import { isHandleType } from '../../../../types/properties/handles.ts';
import { exactInputKey } from '../../input.ts';
import { capturesWrittenBy } from '../../summaries/summary.ts';
import {
  type HandleReach,
  mayHoldOne,
  mayReach,
  mayReachOne,
  nodesAreValues,
} from '../../type-facts/reach.ts';
import type { BodyAnalysis } from '../body.ts';
import { apart, candidatesIn, isInputRooted } from '../callers/inputs.ts';
import { noteCopyOpenings } from '../copy-openings/index.ts';
import { noteStateOpening } from '../copy-openings/state-openings.ts';
import type { FlowState } from '../state/flow-state/facts.ts';
import type { NodeId } from '../state/node-numbering.ts';

import { endPath } from '../state/paths.ts';
import { byTypes, type Via } from '../state/reach-state/via.ts';
import { cellMayChange } from '../state/value-change.ts';

/**
 * A call of code nobody sees: what it was given, those of it it may only read (`readOnly`, given
 * to a plain parameter, calls/unseen-given.ts), and whether nobody can know that code.
 */
export interface UnseenCall {
  readonly given: readonly NodeId[];
  readonly readOnly?: readonly NodeId[];
  readonly unseen: boolean;
  /**
   * Whether the code is a `confined` requirement's, which writes no input but what it is given
   * and its parts (§6.1): it reaches nothing else, and is no code a caller can't bound.
   */
  readonly confined?: boolean;
  /**
   * Whether what it may open was noted already (copy-openings/index.ts), before the call's effects
   * relate what it was given to what it keeps: those are no holders it opens past.
   */
  readonly openingsNoted?: boolean;
  /** Whether its caller substitutes it (the banner). */
  readonly substituted?: boolean;
}

/** Runs code nobody sees: other executions, or the code `call` runs. */
export function runUnseen(analysis: BodyAnalysis, state: FlowState, call?: UnseenCall): void {
  if (call?.unseen === true && call.confined !== true) {
    analysis.unseen = true;
  }
  const { reached, held, all } = unseenReach(analysis, state, call);
  if (call?.openingsNoted !== true) {
    noteUnseenOpenings(analysis, state, call);
  }
  for (const path of analysis.nodes.allPaths()) {
    const read = analysis.nodes.pathOf(path);
    if (read?.kind === 'through' && state.reach.isLive(path) && reached.has(read.root)) {
      endPath(analysis.nodes, state, path);
    }
  }
  if (call !== undefined) {
    separate(analysis, state, reached, !all && call.substituted !== true);
  }
  closeOver(
    analysis,
    state,
    [...reached].filter((node) => state.reach.isLive(node)),
    { held, waits: call === undefined && !analysis.context.policy.relatesInputsAtWaits },
  );
  for (const node of reached) {
    if (analysis.nodes.isCellNode(node) && state.reach.isLive(node)) {
      cellMayChange({ analysis, state }, node);
    }
  }
}

/**
 * What code nobody sees may reach (`reached`), those of it it may only read (`held`), and whether it
 * reaches everything escaped (`all`).
 */
function unseenReach(analysis: BodyAnalysis, state: FlowState, call: UnseenCall | undefined) {
  const all =
    call === undefined ||
    (!analysis.separates && call.confined !== true && call.substituted !== true);
  const reached = new Set(
    [
      ...(all ? state.reach.escaped() : []),
      ...(call === undefined ? [] : accessFrom(analysis, state, call)),
    ].filter((node) => analysis.nodes.isTracked(node) && state.reach.isLive(node)),
  );
  return { reached, held: heldByWords(analysis, state, call), all };
}

/** Notes what code nobody sees may open of the state it reaches (copy-openings/index.ts). */
export function noteUnseenOpenings(
  analysis: BodyAnalysis,
  state: FlowState,
  call: UnseenCall | undefined,
): void {
  // State it was given to read only it may still reach otherwise, as code its caller wrote may.
  const { reached } = unseenReach(analysis, state, call);
  noteCopyOpenings({ analysis, state }, [...reached], true);
  noteStateOpening({ analysis, state });
}

/**
 * Notes what code outliving the body may open once it runs, any time after: a closure made here
 * that the body gives back with `value`, or leaked into state or a global, opens the variables it
 * writes, which no caller sees, as code nobody sees opens them. A second holder of one the body
 * made of what its caller still holds (`let ys = xs` of a plain parameter) is so asked for its
 * `clone` where it is made; holders let go at the exit are none, and a closure that dies with the
 * body opens nothing past where it ran.
 */
export function noteGivenBackOpenings(
  analysis: BodyAnalysis,
  state: FlowState,
  value: NodeId,
): void {
  const variables = accessFrom(analysis, state, {
    given: [value],
    unseen: true,
  }).flatMap((node) => {
    const closure = state.callees.get(node);
    if (closure?.kind !== 'closure') {
      return [];
    }
    const written = capturesWrittenBy(closure.summary);
    return closure.parts.filter(
      (part, index) => analysis.nodes.isCell(part) && written.includes(index),
    );
  });
  noteCopyOpenings({ analysis, state }, variables, true);
}

/** What code given `given` may reach: those, the globals, what was leaked, and what they reach. */
function accessFrom(
  analysis: BodyAnalysis,
  state: FlowState,
  { given, confined = false }: UnseenCall,
): readonly NodeId[] {
  const globals = confined ? [] : analysis.nodes.globalNodes;
  const reached = new Set<NodeId>();
  const pending = [...given, ...globals, ...(confined ? [] : state.reach.leaked())];
  while (pending.length > 0) {
    const node = pending.pop() as NodeId;
    if (!reached.has(node) && state.reach.isLive(node)) {
      reached.add(node);
      pending.push(...state.reach.reachedFrom(node), ...state.reach.aliasesOf(node));
    }
  }
  return [...reached];
}

/**
 * The values code nobody sees may not come to hold, at a grain trusting words (proposal 25B, rule
 * 5): what it was given to a plain parameter, the values a closure so given captured, and the
 * function's own by-value parameters written with no `esc` it wasn't
 * handed with `esc` nor leaked before, which their callers hold and its code may only read, with
 * their parts by value; never a place given by `&`, which code the caller wrote may reassign. Such a
 * value may still hold what the code writes, since what it reaches is no part of it.
 */
export function heldByWords(
  analysis: BodyAnalysis,
  state: FlowState,
  call: UnseenCall | undefined,
): ReadonlySet<NodeId> {
  if (!nodesAreValues(analysis.context.facts.grain)) {
    return new Set();
  }
  const readOnly = call?.readOnly ?? [];
  // A plain parameter stays its caller's whatever was leaked before: a callee keeping one is the
  // words' error where it does, and a handle a part of it holds leaks as the whole input.
  const given = (call?.given ?? []).filter((node) => !readOnly.includes(node));
  const handed = new Set([...given, ...state.reach.leaked()]);
  const handedHere = new Set(given);
  const parameters = analysis.nodes.inputs.flatMap(({ input, node, value }) =>
    input.kind === 'parameter' &&
    !analysis.references.has(value) &&
    !analysis.kept.has(value) &&
    !isHandleTyped(analysis.nodes.typeOf(value))
      ? [node, value]
      : [],
  );
  // A closure given to read is read whole: the values it captured are its own.
  const captured = readOnly.flatMap((node) =>
    [node, ...state.reach.aliasesOf(node)].flatMap((each) =>
      analysis.nodes.pathsFrom(each).filter((path) => {
        const read = analysis.nodes.pathOf(path);
        return read?.part.kind === 'capture' && !isHandleTyped(read.type);
      }),
    ),
  );
  const held = new Set<NodeId>();
  hold([...readOnly, ...captured], handed);
  hold(parameters, handedHere);
  return held;

  function hold(roots: readonly NodeId[], away: ReadonlySet<NodeId>): void {
    const pending = [...roots];
    while (pending.length > 0) {
      const node = pending.pop() as NodeId;
      for (const each of [node, ...state.reach.aliasesOf(node)]) {
        if (!(away.has(each) || held.has(each))) {
          held.add(each);
          // Its parts by value (an array's elements) are its own; a handle's state is not.
          pending.push(
            ...state.reach
              .reachedFrom(each)
              .filter((part) => !isHandleTyped(analysis.nodes.typeOf(part))),
          );
        }
      }
    }
  }
}

/** Whether a node's type, where it has one, is a handle's. */
function isHandleTyped(type: Parameters<typeof isHandleType>[0] | undefined): boolean {
  return type !== undefined && isHandleType(type);
}

/**
 * Notes the inputs unseen code may reach (`access`), and, where the body relies on that
 * (`requires`), the separation of each input (or part of one) it reaches from each that shares
 * nothing with what it reaches: one sharing with that already comes to reach what it may.
 */
function separate(
  analysis: BodyAnalysis,
  state: FlowState,
  reached: ReadonlySet<NodeId>,
  requires: boolean,
): void {
  if (!analysis.recording) {
    return;
  }
  const candidates = candidatesIn(analysis, state);
  const inside = candidates.filter(({ node }) => reached.has(node));
  for (const { input } of inside.filter(({ input: each }) => each.kind !== 'path')) {
    analysis.access.set(exactInputKey(input), input);
  }
  const outside = candidates.filter(
    ({ node }) =>
      requires &&
      !reached.has(node) &&
      ![...reached].some((each) => state.reach.shares(node, each)),
  );
  for (const holder of outside) {
    const holderType = analysis.nodes.typeOf(holder.node);
    for (const value of inside.filter((each) => apart(each.input, holder.input))) {
      if (holderType !== undefined) {
        analysis.requireSeparation({
          kind: 'share',
          origin: 'separation',
          holder: holder.input,
          value: value.input,
          holderType,
          valueType: analysis.nodes.typeOf(value.node),
          lands: 'behind',
        });
      }
    }
  }
}

/**
 * What `live` may come to reach of each other, and what reaches them comes to reach too; never a
 * value `held` says the code may only read (`heldByWords`). Where the body `waits`, at a grain
 * leaving its inputs to its callers (grains/policy.ts `relatesInputsAtWaits`), two values each an
 * input or one with an input are left unrelated.
 */
function closeOver(
  analysis: BodyAnalysis,
  state: FlowState,
  live: readonly NodeId[],
  { held, waits }: { readonly held: ReadonlySet<NodeId>; readonly waits: boolean },
): void {
  const reaches = live.map((node) => [node, analysis.nodes.reachOf(node)] as const);
  const given = (node: NodeId) =>
    [node, ...state.reach.aliasesOf(node)].some((each) => isInputRooted(analysis.nodes, each));
  const callers = (pair: readonly NodeId[]) => waits && pair.every(given);
  for (const [index, [first, firstReach]] of reaches.entries()) {
    for (const [second, secondReach] of reaches.slice(index + 1)) {
      if (!(oneHandle(analysis, state, [first, second]) || callers([first, second]))) {
        relateByTypes(state, [first, firstReach], [second, secondReach], { held, via: byTypes });
      }
    }
  }
  const reached = new Set(live);
  const reaching = state.reach.live().filter((node) => !reached.has(node));
  for (const node of reaching) {
    const through = live.filter(
      (each) => state.reach.reaches(node, each) || state.reach.aliases(node, each),
    );
    for (const target of through.flatMap((each) => [
      ...state.reach.reachedFrom(each),
      ...state.reach.aliasesOf(each),
    ])) {
      if (!held.has(target)) {
        state.reach.addReach(node, target, byTypes);
      }
    }
  }
}

/**
 * Whether two handles are one object: an input as given and the variable of its parameter, which
 * still holds it. Then neither can come to reach the other but through a cycle, which none may pass
 * through (design.md §1). Two values that only may alias may be two objects, and are related as
 * their types allow.
 */
function oneHandle(
  analysis: BodyAnalysis,
  state: FlowState,
  [first, second]: readonly [NodeId, NodeId],
): boolean {
  const types = [analysis.nodes.typeOf(first), analysis.nodes.typeOf(second)];
  const given = analysis.nodes.inputs.some(
    ({ node, value }) =>
      (node === first && value === second) || (node === second && value === first),
  );
  return (
    given &&
    state.reach.aliases(first, second) &&
    types.every((type) => type !== undefined && isHandleType(type))
  );
}

/**
 * Relates two nodes as the declaration graph says values of their types may come to be, through
 * what `via` says (a relation by types alone, where code nobody sees relates what already was);
 * none comes to hold a value `held` keeps out, nor to be one with it.
 */
export function relateByTypes(
  state: Pick<FlowState, 'reach'>,
  [first, firstReach]: readonly [NodeId, HandleReach],
  [second, secondReach]: readonly [NodeId, HandleReach],
  { held = new Set(), via }: { readonly held?: ReadonlySet<NodeId>; readonly via?: Via } = {},
): void {
  // A held value may come to hold what the code writes (a type parameter's may be a handle), but
  // nothing read back out of it makes its holder hold the held value whole.
  if (mayReach(firstReach, secondReach) && !held.has(second)) {
    state.reach.addReach(first, second, via);
    if (!held.has(first)) {
      state.reach.addWhole(second, first);
    }
  }
  if (mayReach(secondReach, firstReach) && !held.has(first)) {
    state.reach.addReach(second, first, via);
    if (!held.has(second)) {
      state.reach.addWhole(first, second);
    }
  }
  if (held.has(first) || held.has(second)) {
    return;
  }
  if (mayHoldOne(firstReach, secondReach)) {
    state.reach.addAlias(first, second, via);
  } else if (mayReachOne(firstReach, secondReach)) {
    state.reach.addShare(first, second, via);
  }
}

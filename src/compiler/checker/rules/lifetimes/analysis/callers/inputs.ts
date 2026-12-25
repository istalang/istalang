/**
 * The inputs a function's findings are lifted to (design.md §5.3), and the parts of them it read
 * (design.md §5.7): a requirement on two fields of one input, `p.a` and
 * `p.b`, is its caller's to check of what it gave, where `p` and `p` would be no requirement.
 *
 * - **An input path** is a part read of an input: of its node as given, or of the parameter that
 *   holds it, where nothing assigns that parameter (`Nodes.isStable`), so the part read is the part
 *   given. A part of an input path is one too.
 * - **A recursive group's members name their inputs whole** (design.md §5.7): a call within the
 *   group maps a parameter to a part of one, so each round would name parts of parts, without
 *   bound. A part shares with its input, so a write behind it requires the value to share nothing
 *   with the input (a `share` pair); field labels, not built, would bring parts back there.
 * - **Pairs** are lifted between inputs on different branches: an input and a part of it are one
 *   value's, so neither may come to reach the other but through a cycle.
 * - **A holder some input names** lifts that input's pair alone (`liftedPairs`), though another
 *   input only reaching the holder on another branch (`p = if c: s.a else: bOf(s)`) would need a
 *   share pair: an over-approximation no caller's verdict tells, since a caller binds each part of
 *   what it gave as the whole holds it, at its types, so the named pair already refuses what the
 *   share pair would (`invalid-cycles-through-joined-holders.ista`). A caller relating a whole's
 *   parts apart would need the reaching holders kept beside the named ones.
 * - **Openings and writes** (the `nodes` grain's, proposal 25B, rule 5) are lifted to every input
 *   and part that is, holds or reaches the node opened or the handle written, so a caller finds them
 *   in what it gave; an opening of a handle's state, only to the input path that is it, which a
 *   caller reads it through. A write of handle state ends the paths read through what may be that
 *   handle.
 */

import type { Type } from '../../../../types/type/index.ts';
import { type Input, inputKey } from '../../input.ts';
import { nodeItemKey, type Requirement } from '../../summaries/summary-items.ts';
import type { BodyAnalysis } from '../body.ts';
import { noteCopyOpenings } from '../copy-openings/index.ts';
import type { FlowState } from '../state/flow-state/facts.ts';
import type { NodeId } from '../state/node-numbering.ts';
import type { Nodes } from '../state/nodes.ts';
import { endPathsThrough, readsBehindHandle } from '../state/paths.ts';
import { sourcesOf } from '../state/value-change.ts';

/** An input, or a part of one, and the node standing for it now. */
export interface Candidate {
  readonly input: Input;
  readonly node: NodeId;
}

/** The inputs and the input paths `state` holds live: what a finding may be lifted to. */
export function candidatesIn(analysis: BodyAnalysis, state: FlowState): readonly Candidate[] {
  const { nodes } = analysis;
  const inputs = nodes.inputs
    .map((slot) => ({ input: slot.input, node: analysis.inputNodeOf(slot) }))
    .filter(({ node }) => state.reach.isLive(node) && nodes.isTracked(node));
  if (!nodes.inputParts) {
    return inputs;
  }
  const paths = nodes.allPaths().flatMap((node) => {
    const input = inputPathOf(nodes, node);
    return input !== undefined && state.reach.isLive(node) && nodes.isTracked(node)
      ? [{ input, node }]
      : [];
  });
  return [...inputs, ...paths];
}

/** The input path `node` is: a part read of an input, or of a part of one. */
function inputPathOf(nodes: Nodes, node: NodeId): Input | undefined {
  const read = nodes.pathOf(node);
  if (
    read === undefined ||
    read.part.kind === 'capture' ||
    read.part.kind === 'related' ||
    read.type === undefined
  ) {
    return undefined;
  }
  const of = inputPathOf(nodes, read.root) ?? inputAt(nodes, read.root);
  return of === undefined
    ? undefined
    : {
        kind: 'path',
        of,
        part: read.part,
        key: nodes.partKey(read.part),
        type: read.type,
      };
}

/** The input `node` is as given: its node, or the parameter holding it that nothing assigns. */
function inputAt(nodes: Nodes, node: NodeId): Input | undefined {
  const slot = nodes.inputs.find(
    (each) => each.node === node || (each.value === node && nodes.isStable(node)),
  );
  return slot?.input;
}

/**
 * What keeping `value` keeps none of: the wholes, only their parts (a struct of handles), that the
 * parts of inputs `value` was made of were read out of, through copies and values made of them
 * (`sourcesOf`), where nothing else it was made of holds such a whole. A whole aliases each part read
 * out of it but holds its other parts' nodes too, so a holder keeping it would keep each part read
 * out of it later; the part stays to be held as long as the input does.
 */
export function partWholes(nodes: Nodes, state: FlowState, value: NodeId): ReadonlySet<NodeId> {
  const sources = sourcesOf(state, value).map((source) => ({
    source,
    wholes: wholesOfPart(nodes, state, source),
  }));
  const wholes = new Set(sources.flatMap((each) => [...each.wholes]));
  return new Set(
    [...wholes].filter((whole) =>
      sources.every(
        ({ source, wholes: ofSource }) =>
          !state.reach.aliases(source, whole) || ofSource.has(whole),
      ),
    ),
  );
}

/**
 * The wholes only of parts an input's part `value` names was read out of (`canon`: a read of the
 * part names it). A temporary's whole is what keeps the temporary's relations once it ends, so it
 * names none.
 */
function wholesOfPart(nodes: Nodes, state: FlowState, value: NodeId): ReadonlySet<NodeId> {
  const part = isInputPart(nodes, value) ? value : state.canon.get(value);
  if (part === undefined || !isInputPart(nodes, part) || !state.reach.isLive(part)) {
    return new Set();
  }
  return new Set(
    state.reach
      .aliasesOf(part)
      .filter((each) => state.reach.isReadOutOf(part, each) && nodes.isOnlyItsParts(each)),
  );
}

/**
 * Whether `node` is a part read inside an input's value, at any depth, through no node: it stands
 * for that part for as long as the input does, since no write ends it.
 */
function isInputPart(nodes: Nodes, node: NodeId): boolean {
  const read = nodes.pathOf(node);
  return (
    read?.kind === 'part' &&
    (isInputPart(nodes, read.root) || inputAt(nodes, read.root) !== undefined)
  );
}

/** Whether `node` is an input or a part of one: its parts' sharing is its caller's to know. */
export function isInputRooted(nodes: Nodes, node: NodeId): boolean {
  return inputPathOf(nodes, node) !== undefined || inputAt(nodes, node) !== undefined;
}

/** Whether two inputs are on different branches: neither is the other or a part of it. */
export function apart(first: Input, second: Input): boolean {
  const firstKey = inputKey(first);
  const secondKey = inputKey(second);
  return !(
    firstKey === secondKey ||
    firstKey.startsWith(`${secondKey}/`) ||
    secondKey.startsWith(`${firstKey}/`)
  );
}

/**
 * Whether `first` and `second` are, or are parts of, members of one union value sharing no value
 * (`Nodes.areExclusiveMembers`): the value given is one member, so no call relates the two, though
 * a body reading both, each on its own branch, holds both live where its branches join.
 */
export function inExclusiveMembers(nodes: Nodes, first: NodeId, second: NodeId): boolean {
  const wholes = (node: NodeId): readonly NodeId[] => {
    const root = nodes.pathOf(node)?.root;
    return root === undefined ? [node] : [node, ...wholes(root)];
  };
  return wholes(first).some((one) =>
    wholes(second).some((other) => nodes.areExclusiveMembers(one, other)),
  );
}

/**
 * The pairs of inputs a write of `value` into `holder` (or, `share`, their separation) would
 * require apart: the one sharing with `value`, the other holding `holder`; or, where no input
 * or part read names `holder` (a recursive group's part, one a call read out), each reaching it:
 * the write lands behind what that input only reaches, so the two may share nothing.
 */
export function liftedPairs(
  analysis: BodyAnalysis,
  state: FlowState,
  {
    holder,
    value,
    kind,
    lands,
  }: Pick<Requirement, 'kind' | 'lands'> & { readonly holder: NodeId; readonly value: NodeId },
): readonly InputPair[] {
  // What a watching handle may give relates by types where a call gives it: a write of it that
  // may close a cycle is found there, not lifted.
  const candidates = candidatesIn(analysis, state).filter(({ input }) => input.kind !== 'watched');
  const sources = candidates.filter(({ node }) => state.reach.carriedBy(value, node));
  const holders = candidates.flatMap(({ input, node }): readonly HolderInput[] => {
    if (kind === 'share') {
      return state.reach.shares(holder, node) ? [{ input, names: true }] : [];
    }
    if (node === holder || state.reach.aliases(node, holder)) {
      return [{ input, names: true }];
    }
    return state.reach.reaches(node, holder) ? [{ input, names: false }] : [];
  });
  const named = holders.some((each) => each.names);
  const closest = named ? holders.filter((each) => each.names) : holders;
  return sources.flatMap((source) =>
    closest
      .filter(({ input }) => apart(input, source.input))
      .map(({ input, names }) => ({
        holder: input,
        value: source.input,
        ...(names ? { kind, lands } : { kind: 'share' as const, lands: 'behind' as const }),
      })),
  );
}

/** Two inputs a requirement names: what may not come to reach (or share with) what. */
type InputPair = Pick<Requirement, 'kind' | 'holder' | 'value' | 'lands'>;

/** An input a write's holder is (`names`), or one only reaching it. */
interface HolderInput {
  readonly input: Input;
  readonly names: boolean;
}

/** Where a body's opening or write is noted: its analysis, and its state there. */
interface Located {
  readonly analysis: BodyAnalysis;
  readonly state: FlowState;
}

/** Which of an analysis's items a node's holders are named in. */
type Items = BodyAnalysis['opens'] | BodyAnalysis['writes'];

/**
 * Notes that the inputs opening any of `named` opens (`openersOf`) have an unbounded `type` node
 * opened; for the copy demands, `opener`'s where the opening is in a holder of its own, the argument
 * a call hands over (../state/bindings.ts `Bound.handed`).
 */
export function opened(
  at: Located,
  { named, opener }: { readonly named: readonly NodeId[]; readonly opener?: NodeId | undefined },
  type: Type,
): void {
  note(at, at.analysis.opens, openersOf(at.analysis, at.state, named), type);
  noteCopyOpenings(at, opener === undefined ? named : [opener], false);
}

/**
 * Notes that the inputs `value` is, or aliases, have an unbounded `type` node opened by code that
 * may run any time on: a closure made here writing the variable `value` is (../captures.ts). Only
 * those: an input the value merely reaches is a part of it, which a write of the variable itself
 * leaves shared, and taking it too asked every caller of a function whose closures write a local
 * it derived from its inputs for a `clone` (FormBuilder's views).
 */
export function openedThroughAliases(at: Located, value: NodeId, type: Type): void {
  const aliased = candidatesIn(at.analysis, at.state).filter(
    ({ node }) => node === value || at.state.reach.aliases(node, value),
  );
  note(at, at.analysis.opens, aliased, type);
}

/** Notes that the inputs holding or reaching any of `nodes` have the state of a `type` written. */
export function written(at: Located, nodes: readonly NodeId[], type: Type): void {
  note(at, at.analysis.writes, holdersOf(at.analysis, at.state, nodes), type);
  for (const node of nodes) {
    endPathsThrough(at.analysis.nodes, at.state, { node, exact: false });
  }
}

function note({ analysis }: Located, into: Items, holders: readonly Candidate[], type: Type): void {
  if (!analysis.recording) {
    return;
  }
  for (const { input } of holders) {
    const item = { input, type };
    into.set(nodeItemKey(item), item);
  }
}

/** The inputs, and parts read of them, that are, hold or reach one of `nodes`. */
function holdersOf(analysis: BodyAnalysis, state: FlowState, nodes: readonly NodeId[]) {
  return candidatesIn(analysis, state).filter(({ node }) =>
    nodes.some(
      (each) => each === node || state.reach.aliases(node, each) || state.reach.reaches(node, each),
    ),
  );
}

/**
 * The inputs, and parts read of them, whose value an opening of `nodes` opens: those that are, hold
 * or reach one of them; of a handle's state, only the input paths that are it (`h->items`). One
 * reaching state shares it through the handle, which no copy of it copies, and one relating to it
 * otherwise may do so only by its type (a generic's), which would open any value its caller gives.
 */
function openersOf(analysis: BodyAnalysis, state: FlowState, nodes: readonly NodeId[]) {
  const values = nodes.filter((each) => !isBehindHandle(analysis.nodes, each));
  return [
    ...holdersOf(analysis, state, values),
    ...candidatesIn(analysis, state).filter(
      ({ node }) => nodes.includes(node) && !values.includes(node),
    ),
  ];
}

/** Whether `node` is a handle's state, or read inside it at any depth. */
function isBehindHandle(nodes: Nodes, node: NodeId): boolean {
  const read = nodes.pathOf(node);
  return read !== undefined && (readsBehindHandle(nodes, read) || isBehindHandle(nodes, read.root));
}

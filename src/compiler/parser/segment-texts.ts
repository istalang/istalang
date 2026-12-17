/**
 * The text of a header segment, one rule for what a reuse compares (incremental/reuse.ts) and what a
 * segment's spelling hashes (`spellingsOf`), so a reused segment spells as a fresh parse would.
 *
 * - **Runs:** a list's consecutive nodes standing in one segment (a module's items, a trait's
 *   members), the text of a header run from the start of the line it begins on to where its last
 *   node ends, its body included where the body takes no segment of its own.
 * - **A segment's spelling** (syntax/tree/positions.ts): the module's path for its own segment; a
 *   header's, the spelling of the segment holding its list (the module's, or its trait's header)
 *   and a hash of its run's text; a body's, its function's header's, which holds that one body.
 *   Two runs of one text under one holder (a declaration written twice, already an error) spell
 *   alike. Rejected: a segment's start in the text, which an edit before it moves while a reuse
 *   keeps it; an ordinal among the runs of one text, which a reuse keeps where a duplicated line
 *   before it shifts a fresh parse's (the reuse sweep found it).
 */

import { hashText } from '../../foundation/language/values/hashes.ts';
import { lastIndexAtMost } from '../../foundation/structures/collections/sorted.ts';
import { sameItems } from '../../foundation/structures/equality.ts';
import { lineStartAt } from '../../foundation/text/line-map.ts';
import type { Module } from '../syntax/declarations/index.ts';
import type { TraitDeclaration } from '../syntax/declarations/type-declarations.ts';
import { bodyOf, type SyntaxTree } from '../syntax/tree/index.ts';
import { type Segment, spanIn } from '../syntax/tree/positions.ts';

export type Item = Module['items'][number];
type Member = TraitDeclaration['members'][number];

/** A node of a list whose items may head segments: a module's item, or a trait's member. */
export type Listed = Item | Member;

/** Consecutive nodes of one list standing in one segment. */
export interface Run<Node extends Listed> {
  readonly segment: Segment;
  readonly nodes: readonly Node[];
  /** The segment's text, for a header; undefined for nodes no segment of their own holds. */
  readonly text: SegmentText | undefined;
}

/** A segment's text from the start of the line it begins on, and its column on that line. */
interface SegmentText {
  readonly text: string;
  readonly column: number;
  readonly regexStarts: readonly number[];
}

/** `nodes`, a list of `tree`'s, as runs of consecutive nodes standing in one segment. */
export function runsOf<Node extends Listed>(
  tree: SyntaxTree,
  nodes: readonly Node[],
): readonly Run<Node>[] {
  const runs: Node[][] = [];
  for (const node of nodes) {
    const last = runs.at(-1);
    if (last?.[0]?.span.segment === node.span.segment) {
      last.push(node);
    } else {
      runs.push([node]);
    }
  }
  return runs.map((run) => {
    const [{ span }] = run as [Node, ...Node[]];
    const to = Math.max(...run.map((node) => endInSegment(tree, node)));
    const text = span.segment.kind === 'header' ? segmentText(tree, span.segment, to) : undefined;
    return { segment: span.segment, nodes: run, text };
  });
}

/**
 * Where `node`'s text ends in its segment: past its body for a function whose body stands there,
 * one not starting its header's item (`i: fn f(): …`), whose body takes no segment of its own
 * (parser.ts `inFunctionBody`), though a function's span is its head's alone.
 */
function endInSegment(tree: SyntaxTree, node: Listed): number {
  const body = node.kind === 'FunctionDeclaration' ? bodyOf(tree, node) : undefined;
  return body?.span.segment === node.span.segment
    ? Math.max(node.span.to, body.span.to)
    : node.span.to;
}

/** The runs of `trait`'s members heading segments of their own; none when it heads none. */
export function memberRunsOf(tree: SyntaxTree, trait: TraitDeclaration): readonly Run<Member>[] {
  const heading = trait.members.filter((member) => member.span.segment !== trait.span.segment);
  return runsOf(tree, heading);
}

/** The text of `segment` of `tree` up to `to`, from the start of the line it begins on. */
export function segmentText(tree: SyntaxTree, segment: Segment, to: number): SegmentText {
  const { start, end } = spanIn(tree, { segment, from: 0, to });
  const lineStart = lineStartAt(tree.source.text, start);
  const regexStarts: number[] = [];
  const before = lastIndexAtMost(tree.regexes, (token) => token.span.start, lineStart - 1);
  for (let i = before + 1; i < tree.regexes.length; i += 1) {
    const token = tree.regexes[i];
    if (token === undefined || token.span.start >= end) {
      break;
    }
    regexStarts.push(token.span.start - lineStart);
  }
  return { text: tree.source.text.slice(lineStart, end), column: start - lineStart, regexStarts };
}

const sameOffsets = sameItems<number>();

/** A change before unchanged bytes may make a division slash into one quoted token. Matching
 * source and relative regex starts determines the entire tokenization of the segment. */
export function sameSegmentText(before: SegmentText, after: SegmentText): boolean {
  return (
    before.text === after.text &&
    before.column === after.column &&
    sameOffsets(before.regexStarts, after.regexStarts)
  );
}

/** The spelling of every segment of `tree` but the module's own (the banner). */
export function spellingsOf(tree: SyntaxTree): ReadonlyMap<Segment, string> {
  const spellings = new Map<Segment, string>();
  spellRuns(tree, runsOf(tree, tree.root.items), tree.source.path, spellings);
  return spellings;
}

/** Spells the header segments `runs` stand in, held by the segment spelled `holder`, and theirs. */
function spellRuns(
  tree: SyntaxTree,
  runs: readonly Run<Listed>[],
  holder: string,
  spellings: Map<Segment, string>,
): void {
  const headers = runs.flatMap(({ segment, nodes, text }) =>
    text === undefined ? [] : [{ segment, nodes, text: text.text }],
  );
  for (const { segment, nodes, text } of headers) {
    const spelled = `${holder}/${String(hashText(text))}`;
    spellings.set(segment, spelled);
    for (const node of nodes) {
      if (node.kind === 'TraitDeclaration') {
        spellRuns(tree, memberRunsOf(tree, node), spelled, spellings);
      }
      const body = node.kind === 'FunctionDeclaration' ? bodyOf(tree, node) : undefined;
      if (body !== undefined && body.span.segment !== segment) {
        spellings.set(body.span.segment, `${spelled}>`);
      }
    }
  }
}

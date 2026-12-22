/**
 * What a provisional pass over a body records of the contexts it reads as declared (§6.1,
 * docs/work/done/inferred-contexts/design.md, "Two passes over a body"): the records of its own
 * function's frame and of each local function's (context-records.ts), and the functions it typed
 * as values before their contexts were solved (constructs/declarations/body-passes.ts).
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { ContextEdge, ContextNeed, FrameRecorder, FrameRecords } from './context-records.ts';

/** How a context is read in a body: as declared, in a provisional pass, or solved. */
export type ContextReading = 'declared' | 'solved';

/** How a body reads contexts: as declared where it is a provisional pass, recording into `records`. */
export function readingOf(records: FrameRecords | undefined): ContextReading {
  return records === undefined ? 'solved' : 'declared';
}

/**
 * What a provisional pass recorded (the banner): its own function's frame's records, each local
 * function's inferring a context of its own, and each function it named as a value taking a
 * context, which it typed as taking its written one, an inferred one none
 * (resolution/choosing/function-values.ts).
 */
export interface ContextRecords extends FrameRecords {
  readonly locals: ReadonlyMap<FunctionDeclaration, FrameRecords>;
  readonly values: readonly FunctionDeclaration[];
}

/** No records: a pass that recorded nothing, or a frame nothing was asked of. */
export const noRecords: ContextRecords = { needs: [], edges: [], locals: new Map(), values: [] };

/** Collects a pass's records as its body is checked: its own function's frame's, and the rest. */
export interface ContextRecorder extends FrameRecorder, ContextRecords {
  /** The recorder of `declaration`'s frame, a local function inferring a context of its own. */
  readonly local: (declaration: FunctionDeclaration) => FrameRecorder;
  readonly value: (declaration: FunctionDeclaration) => void;
}

/** A recorder of one open frame, nothing recorded yet. */
function frameRecorder(): FrameRecorder {
  const needs: ContextNeed[] = [];
  const edges: ContextEdge[] = [];
  return { needs, edges, need: (need) => needs.push(need), edge: (edge) => edges.push(edge) };
}

/** A recorder of a provisional pass, nothing recorded yet. */
export function contextRecorder(): ContextRecorder {
  const locals = new Map<FunctionDeclaration, FrameRecorder>();
  const values: FunctionDeclaration[] = [];
  const local = (declaration: FunctionDeclaration) => {
    const found = locals.get(declaration) ?? frameRecorder();
    locals.set(declaration, found);
    return found;
  };
  return { ...frameRecorder(), locals, values, local, value: (each) => values.push(each) };
}

/**
 * What a function's provisional pass records of the contexts it can't read yet (§6.1,
 * docs/work/inferred-contexts/design.md, "Two passes over a body"): what each open frame was asked
 * for, and the calls in it to functions whose contexts are still inferred. A body's own function's
 * frame is one; a local function named only as a value, which infers a context of its own, is
 * another, recorded apart (`locals`). Solving reads them
 * (constructs/declarations/functions/contexts/context-needs.ts); the final pass, which reads every
 * context solved, records none.
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { Substitution } from '../../types/parts/substitution.ts';
import type { Type } from '../../types/type/index.ts';

/** How a context is read in a body: as declared, in a provisional pass, or solved. */
export type ContextReading = 'declared' | 'solved';

/** How a body reads contexts: as declared where it is a provisional pass, recording into `records`. */
export function readingOf(records: FrameRecords | undefined): ContextReading {
  return records === undefined ? 'solved' : 'declared';
}

/** Where a need comes from: the call bringing it in, by where it is and how it names its callee. */
export interface NeedOrigin {
  readonly span: AnchoredSpan;
  readonly callee: string;
}

/** A field a body asks of its function's open frame: its name, its type, and the call asking. */
export interface ContextNeed {
  readonly name: string;
  readonly type: Type;
  readonly origin: NeedOrigin;
}

/**
 * A call to a function whose context is inferred: the callee, the call's type arguments for its
 * own, the names the call's nearer frames provide, and whether it spreads a struct as the context.
 */
export interface ContextEdge {
  readonly callee: FunctionDeclaration;
  readonly substitution: Substitution;
  readonly provided: ReadonlySet<string>;
  readonly spreads: boolean;
  readonly origin: NeedOrigin;
}

/** What one open frame recorded (the banner): the fields it was asked for, and its calls. */
export interface FrameRecords {
  readonly needs: readonly ContextNeed[];
  readonly edges: readonly ContextEdge[];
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

/** Collects one open frame's records as its body is checked. */
export interface FrameRecorder extends FrameRecords {
  readonly need: (need: ContextNeed) => void;
  readonly edge: (edge: ContextEdge) => void;
}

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

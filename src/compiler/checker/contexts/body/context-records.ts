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

/** Collects one open frame's records as its body is checked. */
export interface FrameRecorder extends FrameRecords {
  readonly need: (need: ContextNeed) => void;
  readonly edge: (edge: ContextEdge) => void;
}

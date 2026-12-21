/**
 * What a function's provisional pass records of the contexts it can't read yet (§6.1,
 * docs/work/inferred-contexts/design.md, "Two passes over a body"): what its open frame was asked
 * for, and the calls to functions whose contexts are still inferred. Solving reads them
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
export function readingOf(records: ContextRecords | undefined): ContextReading {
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

/**
 * What a provisional pass recorded (the banner); and each function it named as a value taking a
 * context, which it typed as taking its written one, an inferred one none
 * (resolution/choosing/function-values.ts).
 */
export interface ContextRecords {
  readonly needs: readonly ContextNeed[];
  readonly edges: readonly ContextEdge[];
  readonly values: readonly FunctionDeclaration[];
}

/** Collects a pass's records as its body is checked. */
export class ContextRecorder implements ContextRecords {
  readonly needs: ContextNeed[] = [];
  readonly edges: ContextEdge[] = [];
  readonly values: FunctionDeclaration[] = [];

  need(need: ContextNeed): void {
    this.needs.push(need);
  }

  edge(edge: ContextEdge): void {
    this.edges.push(edge);
  }

  value(declaration: FunctionDeclaration): void {
    this.values.push(declaration);
  }
}

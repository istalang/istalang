/**
 * The parts of a value its flow doesn't own, one test for the lifetimes and copies rules, which
 * spell them on two path shapes (a flow `Place`, a lifetimes `Input`).
 */

import type { Part } from '../../surface/flow/flow-ir.ts';

/**
 * Whether `part` lies behind a handle, or is what a future gives: state the flow doesn't own, read
 * through a node rather than inside the value it reads.
 */
export function isBehindPart(part: Part): boolean {
  return part.kind === 'behind' || part.kind === 'given';
}

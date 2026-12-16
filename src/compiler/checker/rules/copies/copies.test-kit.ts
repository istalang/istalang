/**
 * What the copy demands' tests share: the codes the rule reports, and the demands a source makes.
 */

import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

export const codes = {
  extra: checkerDiagnostics.extraHolder.code,
  uncaused: checkerDiagnostics.uncausedCopy.code,
  twice: checkerDiagnostics.keptTwice.code,
  unneeded: checkerDiagnostics.unneededClone.code,
  causes: checkerDiagnostics.cloneCausesCopy.code,
  paid: checkerDiagnostics.copyCausedByClone.code,
};

const demands = new Set([codes.extra, codes.uncaused, codes.twice]);

/** The demands `source` reports, by code and span text, marks and warnings left out. */
export function demandsOf(source: string) {
  const { codes: found, spanTexts } = reported(source);
  const kept = found.flatMap((code, index) => (demands.has(code) ? [index] : []));
  return {
    codes: kept.map((index) => found[index]),
    spanTexts: kept.map((index) => spanTexts[index]),
  };
}

export const none = { codes: [], spanTexts: [] };

/** Stand-ins for the std the demands are written over: orders, carts and a shared slot. */
export const orders = `
struct Line { n: Int }
struct Order { id: Int, lines: Array<Line> = [] }
shared struct Slot { order: Order? = none }
fn put(self: Slot, esc order: Order): self->order = order
shared struct Cart { items: Array<Line> = [] }
shared struct State { cart: Cart = Cart{}, orders: Array<Order> = [] }
fn log(n: Int): ()
`;

/**
 * `confined` checked against a function's summary (§6.1; proposal 25B, rule 5): it writes no input
 * but its parameters and their parts. An ambient write is any write, keep, reassignment or opening
 * of an input rooted elsewhere (a global, a cell, a capture, what a watching handle gives, what a
 * callback returns), or code it can't see, which may write anything. A native's `confined` is a
 * claim its callers trust (rule 8), so only a function with code is held to it here.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { NestedParameter } from '../../check.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { FlowFunction } from '../../surface/flow/flow-ir.ts';
import { type Input, rootInput } from '../lifetimes/input.ts';
import type { Summary } from '../lifetimes/summaries/summary.ts';

/** What `declaration`, written `confined`, writes beyond its parameters, each named once. */
export function confinedDiagnostics(
  declaration: FunctionDeclaration,
  {
    summary,
    flow,
  }: {
    readonly summary: Summary;
    readonly flow: FlowFunction | undefined;
    readonly parameters: readonly NestedParameter[];
  },
): readonly Diagnostic<AnchoredSpan>[] {
  if (flow === undefined) {
    return [];
  }
  const written = [
    ...summary.writes.map(({ input }) => input),
    ...summary.effects.map(({ from }) => from),
    ...summary.reassigns,
    ...summary.opens.map(({ input }) => input),
  ]
    .map(rootInput)
    .filter((input) => input.kind !== 'parameter');
  const named = new Set(written.map(ambientText));
  if (summary.unseen) {
    named.add('what code it can’t see may write');
  }
  const name = declaration.name.text;
  return [...named].map((text) =>
    checkerDiagnostics.confinedWrites(declaration.name.span, name, text),
  );
}

/** How a message names an input other than a parameter. */
function ambientText(input: Input): string {
  switch (input.kind) {
    case 'global':
      return `'${input.entity.name.text}'`;
    case 'capture':
    case 'cell':
      return 'a variable it captures';
    case 'invocation':
      return 'what a function it was given returns';
    case 'watched':
      return 'what a watching handle gives';
    default:
      return 'state it reaches';
  }
}

/**
 * A collection's own functions (§3.3, §10.2).
 *
 * - Writing an element is one call, whoever writes it: `op_setIndex(&container, key, element)`,
 *   found like an operator's function, so any type with an `op_setIndex` takes element writes. A
 *   place's element written (`xs[i] = v`, `&m[k]`) and a map literal's entry of a declared type
 *   (§3.3: an entry is `c[k] = v`) both make it here.
 * - They run at once: an element no slot holds is read with `op_index` and written back with
 *   `op_setIndex` around the change that the statement making it needs done there and then
 *   (places.ts), and a map literal of a
 *   declared type assigns its entries with `op_setIndex` before the literal has a value. An async one
 *   would give a future where a value or a finished write is needed, so none may be async.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import { operatorFunctions } from '../../../../foundation/language/well-known/implicit-calls.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { ImplicitRole } from '../../surface/calls/call-sites.ts';
import type { ResolvedCall } from '../../surface/calls/resolved-call.ts';
import type { Type } from '../../types/type/index.ts';
import { implicitCall } from '../applying/implicit.ts';
import { topLevelCandidates } from '../choosing/candidates.ts';

/** An element written: by which construct and role, into what, and what to report when it can't. */
interface ElementWrite {
  readonly node: NodeOf<string>;
  readonly role: ImplicitRole;
  readonly container: Type;
  readonly key: Type;
  readonly element: Type;
  readonly failure: () => Diagnostic<AnchoredSpan>;
}

/**
 * Makes the `op_setIndex` call writing an element; false after a report. One written into a local
 * whose uses still decide its type, as `m["a"] = 1` into an open `[:]`, is made once they have, so
 * what is written bounds the local rather than settling it first (proposal 21, Rule 3).
 */
export function writeElement(context: BodyContext, write: ElementWrite): boolean {
  const { container, key, element } = write;
  const made = context.locals.settledFor([container, key, element], (solved) =>
    madeElementWrite(context, {
      ...write,
      container: solved(container),
      key: solved(key),
      element: solved(element),
    }),
  );
  return made ?? true;
}

/** Makes the `op_setIndex` call writing an element as it now stands; false after a report. */
function madeElementWrite(context: BodyContext, write: ElementWrite): boolean {
  const { node, role, container, key, element } = write;
  const name = operatorFunctions.setIndex;
  const made = implicitCall(context, {
    node,
    role,
    candidates: topLevelCandidates(context.checker, context.module, name, [
      container,
      key,
      element,
    ]),
    arguments: [
      { type: container, passing: 'reference' },
      { type: key, passing: 'value' },
      { type: element, passing: 'value' },
    ],
    failure: write.failure,
  });
  return made !== undefined && runsAtOnce(context, context.implicit.of(node, role), node.span);
}

/**
 * Whether `call` runs at once; false after reporting at `at` that it is async, giving a future,
 * whatever its head (§6.4).
 */
export function runsAtOnce(
  context: BodyContext,
  call: ResolvedCall | undefined,
  at: AnchoredSpan,
): boolean {
  const { checker } = context;
  if (
    call === undefined ||
    checker.fitting.awaitedOf(checker.resultOf(call.function))?.value === undefined
  ) {
    return true;
  }
  context.report(checkerDiagnostics.asyncCollectionFunction(at, call.function.name.text));
  return false;
}

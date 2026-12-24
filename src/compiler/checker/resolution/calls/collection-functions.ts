/**
 * A collection's own functions (§3.3, §10.2).
 *
 * - Writing an element is one call, whoever writes it: `op_setIndex(&container, key, element)`,
 *   found like an operator's function, so any type with an `op_setIndex` takes element writes. A
 *   place's element written (`xs[i] = v`, `&m[k]`, and the keyed `x.k = v`) and a map literal's entry
 *   of a declared type (§3.3: an entry is `c[k] = v`) both make it here. One written may be into a
 *   container its `op_setIndex` takes by value, holding a handle to what it changes; a map literal
 *   builds its container, so it takes the `&` alone.
 * - Several overloads may take a container and a key, each its own type of value: the value then
 *   chooses, known once it is checked (`elementTaken`, `elementTakenFor`).
 * - They run at once: an element no slot holds is read with `op_index` and written back with
 *   `op_setIndex` around the change that the statement making it needs done there and then
 *   (places.ts), and a map literal of a
 *   declared type assigns its entries with `op_setIndex` before the literal has a value. An async one
 *   would give a future where a value or a finished write is needed, so none may be async.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import { operatorFunctions } from '../../../../foundation/language/well-known/implicit-calls.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { type Expression, unparenthesized } from '../../../syntax/expressions/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import { bodySite, silent } from '../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { ImplicitRole } from '../../surface/calls/call-sites.ts';
import type { ResolvedCall } from '../../surface/calls/resolved-call.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { completeInference } from '../../types/inference/complete.ts';
import { substitute } from '../../types/parts/substitution.ts';
import type { Type } from '../../types/type/index.ts';
import { neverType } from '../../types/type/primitives.ts';
import { writtenLiteral } from '../../types/written/written-literals.ts';
import { type ImplicitRequest, implicitCall } from '../applying/implicit.ts';
import { topLevelCandidates } from '../choosing/candidates.ts';
import { type Choice, choose } from '../choosing/choice.ts';
import { settlingAt } from '../conformance/conformance.ts';

/** An element written: by which construct and role, into what, and what to report when it can't. */
interface ElementWrite {
  readonly node: NodeOf<string>;
  readonly role: ImplicitRole;
  readonly container: Type;
  readonly key: Type;
  /** The key as written, where a name spells it (`x.k`). */
  readonly keyNode?: Expression | undefined;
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
  const { node, role } = write;
  const made = implicitCall(context, setIndexRequest(context, write));
  return made !== undefined && runsAtOnce(context, context.implicit.of(node, role), node.span);
}

/** An element an assignment writes whole, before its value is known. */
export type WrittenElement = Omit<ElementWrite, 'role' | 'element' | 'failure'>;

/**
 * What the `op_setIndex` functions taking an element's container and key take (§10.2): the types of
 * its value, one for each telling them apart, and whether any takes the container by `&`.
 */
export interface TakenElement {
  readonly types: readonly Type[];
  readonly byReference: boolean;
}

/**
 * What an element `x[k] = v` writes takes, whatever its value: the value parameter of each
 * `op_setIndex` its container and key fit, instantiated by them; undefined where none takes them.
 * A probe: it chooses with no scope, so each candidate's system is its own, and settles that system
 * alone, recording and reporting nothing (AGENTS.md "Probes do not mutate"); the place's write makes
 * the call once the value is known, and reports there (`writeElement`).
 */
export function elementTaken(
  context: BodyContext,
  written: WrittenElement,
): TakenElement | undefined {
  // A value of no type yet fits any value parameter, and gives a type parameter nothing (§8.1).
  const request = probeOf(context, written, neverType);
  const taken = request.candidates.flatMap((candidate) => {
    const choice = choose(context.checker, [candidate], request.arguments, {});
    const type = valueTypeOf(context, written, choice);
    return type === undefined || choice.kind !== 'chosen'
      ? []
      : [{ type, passing: choice.application.signature.parameters[0]?.passing }];
  });
  const types = taken
    .map(({ type }) => type)
    .filter((type, index, all) => all.findIndex((each) => sameNormalForm(each, type)) === index);
  return types.length === 0
    ? undefined
    : { types, byReference: taken.some(({ passing }) => passing?.kind === 'reference') };
}

/**
 * The type an element takes `value` as: the value parameter of the `op_setIndex` its container, key
 * and value choose; undefined where they choose none. A probe, as `elementTaken` is.
 */
export function elementTakenFor(
  context: BodyContext,
  written: WrittenElement,
  value: { readonly type: Type; readonly node: Expression | undefined },
): Type | undefined {
  const { candidates, arguments: given } = probeOf(context, written, value.type, value.node);
  return valueTypeOf(context, written, choose(context.checker, candidates, given, {}));
}

/** The type the value of `written` fills in the call `choice` chose, instantiated by it alone. */
function valueTypeOf(
  context: BodyContext,
  written: WrittenElement,
  choice: Choice,
): Type | undefined {
  if (choice.kind !== 'chosen') {
    return undefined;
  }
  const { signature, inference, slots } = choice.application;
  const value = slots.get(2);
  const site = silent(bodySite(context, written.node));
  const settling = settlingAt(site, signature);
  const completion = completeInference(
    context.checker,
    signature.typeParameters,
    inference,
    settling,
  );
  return value === undefined || completion.kind !== 'complete'
    ? undefined
    : substitute(value.type, completion.substitution, context.checker.typeRules);
}

/**
 * The call writing a value of type `element`, given by `node` if one gives it, asks for, for a
 * probe to choose by: a key or a value written as a literal read as one, as the call itself does.
 */
function probeOf(
  context: BodyContext,
  written: WrittenElement,
  element: Type,
  node?: Expression,
): Pick<ImplicitRequest, 'candidates' | 'arguments'> {
  const { checker, module } = context;
  const write = { ...written, role: 'write', element, failure: unreported } as const;
  const { candidates, arguments: given } = setIndexRequest(context, write);
  const value = {
    ...checker.producerOf(module, node, element),
    passing: 'value',
    literal: node && writtenLiteral(unparenthesized(node)),
  } as const;
  return { candidates, arguments: [...given.slice(0, 2), value] };
}

/** The failure of a probe that reports none. */
const unreported = () => unreachable('A probe reports no failure.');

/** The `op_setIndex(&container, key, element)` call `write` asks for, by value where it takes it so. */
function setIndexRequest(context: BodyContext, write: ElementWrite): ImplicitRequest {
  const { node, role, container, key, keyNode, element } = write;
  return {
    node,
    role,
    candidates: topLevelCandidates(context.checker, context.module, operatorFunctions.setIndex, [
      container,
      key,
      element,
    ]),
    arguments: [
      { type: container, passing: role === 'write' ? 'receiver' : 'reference' },
      {
        type: key,
        passing: 'value',
        node: keyNode,
        literal: keyNode && writtenLiteral(unparenthesized(keyNode)),
      },
      { type: element, passing: 'value' },
    ],
    failure: write.failure,
  };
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

/**
 * Calls the toolchain makes on its own to plain functions it knows (§10.2, §8.2), with no written
 * call to report at: a type's `dispose` (rules/disposal/disposal.ts), a json-module helper a codec
 * calls (rules/boundary/json-forms.ts), or the defaults a struct literal leaves fields to
 * (constructs/expressions/structs/literal-fields/index.ts). Each is chosen, instantiated and made
 * as a written call is (choosing/choice.ts, conformance/conformance.ts, ../choosing/calls-made.ts),
 * its constraints' witnesses found as anywhere, but nothing is reported: failing gives undefined,
 * and each caller says what that means.
 *
 * - The candidates are plain functions, never a type parameter's requirement, so the call made is
 *   always a function call.
 * - A call given its type arguments leaves every argument for the chosen function to decide, so
 *   candidates are chosen per arity, each with as many arguments as it takes.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';

import type { CheckerContext } from '../../contexts/context.ts';
import { searchSite, type UseSite } from '../../contexts/use-site.ts';
import type { FunctionCall } from '../../surface/calls/resolved-call.ts';
import { shownParametersOf } from '../../surface/declared/parameters.ts';
import type { Type } from '../../types/type/index.ts';
import type { CallArgument } from '../choosing/binding/call-arguments.ts';
import { callMade } from '../choosing/calls-made.ts';
import type { Candidate } from '../choosing/candidates.ts';
import { type Application, choose } from '../choosing/choice.ts';
import { instantiate } from '../conformance/conformance.ts';

/**
 * The call to the one function of `candidates` taking `callArguments`; undefined when none or
 * several do, or a constraint isn't met.
 */
export function silentCall(
  checker: CheckerContext,
  candidates: readonly Candidate[],
  callArguments: readonly CallArgument[],
): FunctionCall | undefined {
  const choice = choose(checker, candidates, callArguments);
  return choice.kind === 'chosen'
    ? functionCallOf(searchSite(checker), choice.application)
    : undefined;
}

/**
 * The call to one of `candidates` with `typeArguments`, its constraints met as `site` meets them;
 * undefined when none takes them, several do, or a constraint isn't met.
 */
export function callWithTypes(
  checker: CheckerContext,
  candidates: readonly Candidate[],
  typeArguments: readonly Type[],
  site: UseSite = searchSite(checker),
): FunctionCall | undefined {
  const written = typeArguments.length === 0 ? undefined : typeArguments;
  const byArity = Map.groupBy(
    candidates,
    (candidate) => shownParametersOf(checker, candidate.declaration).length,
  );
  const applications: Application[] = [];
  for (const [arity, group] of byArity) {
    const decided = Array.from({ length: arity }, () => ({
      type: undefined,
      passing: 'value' as const,
    }));
    const choice = choose(checker, group, decided, { written });
    if (choice.kind === 'several') {
      return undefined;
    }
    if (choice.kind === 'chosen') {
      applications.push(choice.application);
    }
  }
  const [only] = applications;
  return applications.length === 1 && only !== undefined ? functionCallOf(site, only) : undefined;
}

/** The call `application` makes, instantiated at `site`; undefined when a constraint isn't met. */
function functionCallOf(site: UseSite, application: Application): FunctionCall | undefined {
  const instantiation = instantiate(site, application);
  if (instantiation === undefined) {
    return undefined;
  }
  const call = callMade(application, instantiation);
  return call.kind === 'function'
    ? call
    : unreachable(`The toolchain called '${call.function.name.text}', a requirement, on its own.`);
}

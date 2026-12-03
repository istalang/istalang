/**
 * Summaries composed (design.md §5.4): one re-expressed over the inputs a binding gives it, as a
 * witness's is over the arguments of the call through the requirement it meets, several joined
 * into what a call that may run any of them does, and one's effects composed as applying them
 * composes them.
 */

import type { Binding } from '../../../surface/calls/call-bindings.ts';
import type { Type } from '../../../types/type/index.ts';
import { type Input, sameInput } from '../input.ts';
import { type GivenValue, type Summary, summaryOf } from './summary.ts';
import { type Effect, effectKey, mappedCycle, type Requirement } from './summary-items.ts';

/** What a check of a function's writes reads of its summary (escaping.ts). */
type Checked = Pick<Summary, 'requirements' | 'always'>;

/**
 * What `summary` requires and always closes, as a call instantiating its function sees it: every
 * type it names in its function's type parameters' scope mapped by `substitute`, its requirements'
 * holder and value types, their parts of inputs' types and its always cycles' alike, so no check
 * reads a type parameter the call has made known. The rest of a summary is applied at a call,
 * which binds it whole (`boundBy`).
 */
export function instantiated(summary: Checked, substitute: (type: Type) => Type): Checked {
  const mapped = mappedInput((index) => ({ kind: 'parameter', index }), substitute);
  return {
    requirements: summary.requirements.flatMap((each) =>
      mappedRequirement(each, mapped, substitute),
    ),
    always: summary.always.map((cycle) => mappedCycle(cycle, substitute)),
  };
}

/**
 * `summary` over the inputs `binding` gives its parameters: each parameter the one its source
 * argument is, its types mapped by `substitute`. An input bound to none, a default, says nothing
 * of the call.
 */
export function boundBy(
  summary: Summary,
  binding: Binding,
  substitute: (type: Type) => Type,
): Summary {
  return mappedSummary(
    summary,
    (index) => {
      const source = binding[index];
      return source?.kind === 'argument' ? { kind: 'parameter', index: source.index } : undefined;
    },
    substitute,
  );
}

/**
 * `summary`, each parameter it names mapped by `parameterOf` (none where it gives none), each
 * type by `substitute`.
 */
function mappedSummary(
  summary: Summary,
  parameterOf: (index: number) => Input | undefined,
  substitute: (type: Type) => Type,
): Summary {
  const mapped = mappedInput(parameterOf, substitute);
  const inputs = (list: readonly Input[]) => list.flatMap((input) => mapped(input) ?? []);
  const related = <Related extends { readonly input: Input }>(list: readonly Related[]) =>
    list.flatMap((each) => {
      const input = mapped(each.input);
      return input === undefined ? [] : [{ ...each, input }];
    });
  return summaryOf({
    ...summary,
    effects: summary.effects.flatMap((effect) => {
      const from = mapped(effect.from);
      const to = mapped(effect.to);
      return from === undefined || to === undefined ? [] : [{ ...effect, from, to }];
    }),
    result: { ...summary.result, relations: related(summary.result.relations) },
    gives: { ...summary.gives, relations: related(summary.gives.relations) },
    requirements: summary.requirements.flatMap((each) =>
      mappedRequirement(each, mapped, substitute),
    ),
    always: summary.always.map((cycle) => mappedCycle(cycle, substitute)),
    callReach: inputs(summary.callReach),
    leaks: inputs(summary.leaks),
    calls: inputs(summary.calls),
    reassigns: inputs(summary.reassigns),
    access: inputs(summary.access),
    conversions: summary.conversions.flatMap(({ to, member }) => {
      const into = substitute(to);
      return into.kind === 'any' ? [{ to: into, member: substitute(member) }] : [];
    }),
  });
}

/** An input mapped: a parameter by `parameterOf` (to none where it gives none), a part's type by `substitute`. */
function mappedInput(
  parameterOf: (index: number) => Input | undefined,
  substitute: (type: Type) => Type,
): (input: Input) => Input | undefined {
  const mapped = (input: Input): Input | undefined => {
    if (input.kind === 'path') {
      const of = mapped(input.of);
      return of === undefined ? undefined : { ...input, of, type: substitute(input.type) };
    }
    return input.kind === 'parameter' ? parameterOf(input.index) : input;
  };
  return mapped;
}

/** `requirement` over mapped inputs and types; none where an input it names maps to none. */
function mappedRequirement(
  requirement: Requirement,
  mapped: (input: Input) => Input | undefined,
  substitute: (type: Type) => Type,
): readonly Requirement[] {
  const holder = mapped(requirement.holder);
  const value = mapped(requirement.value);
  return holder === undefined || value === undefined
    ? []
    : [
        {
          ...requirement,
          holder,
          value,
          holderType: substitute(requirement.holderType),
          valueType:
            requirement.valueType === undefined ? undefined : substitute(requirement.valueType),
        },
      ];
}

/** What a call that may run any of `summaries`' functions does: what each may. */
export function joinedSummaries(summaries: readonly Summary[]): Summary {
  const all = <Item>(list: (summary: Summary) => readonly Item[]) => summaries.flatMap(list);
  const value = (given: (summary: Summary) => GivenValue): GivenValue => ({
    relations: all((summary) => given(summary).relations),
    reachesItself: summaries.some((summary) => given(summary).reachesItself),
  });
  return summaryOf({
    effects: all((summary) => summary.effects),
    result: value((summary) => summary.result),
    gives: value((summary) => summary.gives),
    requirements: all((summary) => summary.requirements),
    always: all((summary) => summary.always),
    callReach: all((summary) => summary.callReach),
    leaks: all((summary) => summary.leaks),
    unseen: summaries.some((summary) => summary.unseen),
    observesHeap: summaries.some((summary) => summary.observesHeap),
    calls: all((summary) => summary.calls),
    reassigns: all((summary) => summary.reassigns),
    access: all((summary) => summary.access),
    conversions: all((summary) => summary.conversions),
  });
}

/**
 * `summary`, its effects with what applying them makes of each other: a caller applying `a ⇝ b`
 * and `b ⇝ c` comes to `a ⇝ c` too, in either order. `a` reaching only what `b` reaches composes
 * with nothing: what `b` comes to reach after it stays apart from it.
 */
export function composedEffects(summary: Summary): Summary {
  const effects = new Map(summary.effects.map((each) => [effectKey(each), each] as const));
  let grown = true;
  while (grown) {
    grown = false;
    for (const first of [...effects.values()].filter(({ inside }) => !inside)) {
      for (const second of [...effects.values()].filter(({ from }) => sameInput(from, first.to))) {
        const composed: Effect = { from: first.from, to: second.to, inside: second.inside };
        if (!effects.has(effectKey(composed))) {
          effects.set(effectKey(composed), composed);
          grown = true;
        }
      }
    }
  }
  return summaryOf({ ...summary, effects: [...effects.values()] });
}

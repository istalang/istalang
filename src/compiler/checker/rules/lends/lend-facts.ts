/**
 * What a function does with the places its `&` parameters refer to, which its callers' lends
 * depend on (proposal 25B, rule 7): facts over the call graph, bottom up.
 *
 * - **Passed on to an async call** (`passedToAsync`): a `&` parameter passed by `&` (at any path) to
 *   an async function or function value, directly or through a function that does. A caller lending
 *   an element into it is the error: the async call may run past the lend.
 * - **Lent to a function parameter** (`lentToFunctions`): a `&` parameter's element or handle value
 *   passed by `&` to a call of a function parameter, directly or through a function that does with
 *   the parameters this one passes it. The caller, knowing the function passed, checks it.
 * - **Bottom up, by groups:** a function reads its callees' facts. A recursive group starts from no
 *   facts and is solved together until none changes. Both facts only grow, over finitely many
 *   parameters.
 * - **Its own flows only:** a closure it makes lends nothing for it.
 */

import { sameItems } from '../../../../foundation/structures/equality.ts';
import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import { parameterOfArgument } from '../../surface/calls/call-bindings.ts';
import type { FlowFunction, OperationOf, Place } from '../../surface/flow/flow-ir.ts';
import type { ParameterSlot } from '../../types/type/index.ts';
import { codeFlowsOf } from '../flow/function-code.ts';
import type { Lifetimes } from '../lifetimes/lifetimes.ts';
import { isLent } from './place-paths.ts';
import { parameterOf } from './traced-values.ts';

/** A `&` parameter's place lent to a call of a function parameter, by their positions. */
interface LentToFunction {
  readonly reference: number;
  readonly function: number;
}

export interface LendFacts {
  readonly passedToAsync: ReadonlySet<number>;
  readonly lentToFunctions: readonly LentToFunction[];
}

const noFacts: LendFacts = { passedToAsync: new Set(), lentToFunctions: [] };

/** A call of a flow, and the position of the callee's parameter each of its arguments fills. */
export type FlowCall = OperationOf<'call'> | OperationOf<'callValue'>;

/** The parameter each argument of `call` fills, by the argument's position. */
export function parameterPositions(call: FlowCall): (argument: number) => number | undefined {
  if (call.op === 'callValue') {
    return (argument) => argument;
  }
  const positions = parameterOfArgument(call.call.binding);
  return (argument) => positions.get(argument);
}

/** Whether `call` gives a future: an async function's or function value's (§6.4). */
export function isAsyncCall(checker: CheckerContext, flow: FlowFunction, call: FlowCall): boolean {
  const type = flow.values[call.into]?.type;
  return type !== undefined && checker.fitting.awaitedOf(type)?.value !== undefined;
}

export class LendFactsOf {
  readonly #checker: CheckerContext;
  readonly #lifetimes: Pick<Lifetimes, 'groupOf'>;
  readonly #groups: EntryTable<
    CheckerNote,
    FunctionDeclaration,
    ReadonlyMap<FunctionDeclaration, LendFacts>
  >;

  constructor(checker: CheckerContext, lifetimes: Pick<Lifetimes, 'groupOf'>) {
    this.#checker = checker;
    this.#lifetimes = lifetimes;
    this.#groups = checker.entries.table({
      name: 'lend facts',
      compute: (head: FunctionDeclaration) => this.#solved(head),
    });
  }

  /** What `declaration` does with its `&` parameters' places (the banner). */
  of(declaration: FunctionDeclaration): LendFacts {
    const [head = declaration] = this.#lifetimes.groupOf(declaration);
    return this.#groups.get(head).get(declaration) ?? noFacts;
  }

  /** The facts of the group `head` names, solved together from none. */
  #solved(head: FunctionDeclaration): ReadonlyMap<FunctionDeclaration, LendFacts> {
    const members = this.#lifetimes.groupOf(head);
    const known = new Map<FunctionDeclaration, LendFacts>(members.map((each) => [each, noFacts]));
    const factsOf = (callee: FunctionDeclaration) => known.get(callee) ?? this.of(callee);
    for (let changed = true; changed; ) {
      changed = false;
      for (const member of members) {
        const facts = this.#factsOf(member, factsOf);
        if (!sameFacts(facts, known.get(member) ?? noFacts)) {
          known.set(member, facts);
          changed = true;
        }
      }
    }
    return known;
  }

  /** `declaration`'s facts, its callees' read through `factsOf`. */
  #factsOf(
    declaration: FunctionDeclaration,
    factsOf: (callee: FunctionDeclaration) => LendFacts,
  ): LendFacts {
    const found: FoundFacts = { passedToAsync: new Set(), lent: new Map() };
    const parameters = this.#checker.parametersOf(declaration);
    for (const flow of codeFlowsOf(this.#checker, declaration)) {
      for (const call of callsOf(flow)) {
        const callee = call.op === 'call' ? factsOf(call.call.function) : noFacts;
        const isAsync = isAsyncCall(this.#checker, flow, call);
        for (const passed of passedReferences(flow, call, parameters)) {
          foundAt(found, { flow, call, passed, callee, isAsync });
        }
      }
    }
    return { passedToAsync: found.passedToAsync, lentToFunctions: [...found.lent.values()] };
  }
}

/** The facts a function's calls show so far, each lent pair once. */
interface FoundFacts {
  readonly passedToAsync: Set<number>;
  readonly lent: Map<string, LentToFunction>;
}

/** Adds what `call` passing `passed` shows, the callee's facts `callee`, to `found`. */
function foundAt(
  found: FoundFacts,
  {
    flow,
    call,
    passed,
    callee,
    isAsync,
  }: {
    readonly flow: FlowFunction;
    readonly call: FlowCall;
    readonly passed: PassedReference;
    readonly callee: LendFacts;
    readonly isAsync: boolean;
  },
): void {
  const { filled, reference } = passed;
  if (isAsync || (filled !== undefined && callee.passedToAsync.has(filled))) {
    found.passedToAsync.add(reference);
  }
  for (const function_ of lentTo(flow, call, passed, callee)) {
    found.lent.set(`${reference}:${function_}`, { reference, function: function_ });
  }
}

/** A place `call` is passed by `&`, rooted at the `&` parameter `reference` of its caller. */
interface PassedReference {
  readonly reference: number;
  readonly place: Place;
  /** The callee's parameter it fills. */
  readonly filled: number | undefined;
}

/** The places `call` is passed by `&` that its caller's `&` parameters root. */
function passedReferences(
  flow: FlowFunction,
  call: FlowCall,
  parameters: readonly Pick<ParameterSlot, 'passing'>[],
): readonly PassedReference[] {
  const position = parameterPositions(call);
  return call.arguments.flatMap((argument, index) => {
    if (argument.kind !== 'place') {
      return [];
    }
    const reference = parameterOf(flow, argument.place.root);
    return reference !== undefined && parameters[reference]?.passing.kind === 'reference'
      ? [{ reference, place: argument.place, filled: position(index) }]
      : [];
  });
}

/**
 * The caller's function parameters `passed` is lent to through `call`: the one `call` calls, where
 * the place is lent, and those the callee lends its own parameter to, where the caller passes its
 * function parameters for them.
 */
function lentTo(
  flow: FlowFunction,
  call: FlowCall,
  passed: PassedReference,
  callee: LendFacts,
): readonly number[] {
  const invoked =
    call.op === 'callValue' && isLent(passed.place) ? parameterOf(flow, call.callee) : undefined;
  const position = parameterPositions(call);
  const through = callee.lentToFunctions.flatMap((each) => {
    if (each.reference !== passed.filled) {
      return [];
    }
    const given = call.arguments.find((_, index) => position(index) === each.function);
    const function_ = given?.kind === 'value' ? parameterOf(flow, given.value) : undefined;
    return function_ === undefined ? [] : [function_];
  });
  return invoked === undefined ? through : [invoked, ...through];
}

/** The calls `flow` makes, each a call of a function or of a function value. */
export function callsOf(flow: FlowFunction): readonly FlowCall[] {
  return flow.blocks.flatMap(({ operations }) =>
    operations.filter(
      (operation): operation is FlowCall => operation.op === 'call' || operation.op === 'callValue',
    ),
  );
}

const sameLent = sameItems<LentToFunction>(
  (first, second) => first.reference === second.reference && first.function === second.function,
);

function sameFacts(first: LendFacts, second: LendFacts): boolean {
  return (
    first.passedToAsync.size === second.passedToAsync.size &&
    [...first.passedToAsync].every((each) => second.passedToAsync.has(each)) &&
    sameLent(first.lentToFunctions, second.lentToFunctions)
  );
}

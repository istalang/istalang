/**
 * What a function or `any` value may give back that no caller binds (§16): a watched value, what a
 * `deref` gives, and a global, any global, never which. A call of such a value whose code this body
 * can't see gives it back beside what that code reaches (../calls/calls.ts `unknownCall`), so a
 * write of the call's result closes the cycle a call of the code itself would.
 *
 * - **Read off a summary** (`givenBackBy`): the inputs its result is, or is read out of, among
 *   those, a global's as any global's, and what an input of its own may give back (`givenBack`),
 *   which its caller binds to what the value it passed gives back (../state/bindings.ts).
 * - **Derived from the flow, never stored** (`givenBackOf`): a value gives back what each value it
 *   steps back to over copies, joins, part reads, a value's parts and a call's result read out of
 *   an argument (../state/flow-writes.ts `walkedBack`) was made as: a closure as its summary says over what it captured, a function
 *   named as a value as its own, an input what its caller's value may, and a value put into an
 *   `any` what the witnesses that puts in do (../../summaries/dispatch.ts `callsPutIn`),
 *   whichever requirement is called. A straight closure's call runs its summary instead, which
 *   says this and more (../calls/callbacks/substituted-invocations.ts): the same reading of it.
 *
 * Over-approximate, as the lifetimes rule is, but only over these steps: a value read out of a
 * global's state, which this body sees no write of, gives back nothing beside what it reaches
 * (B911).
 */

import type { FunctionCall } from '../../../../surface/calls/resolved-call.ts';
import type { Argument, Operation, ValueId } from '../../../../surface/flow/flow-ir.ts';
import { type Input, inputKey, rootInput } from '../../input.ts';
import type { Summary } from '../../summaries/summary.ts';
import { type BackSteps, sourcesOf, stepBack } from '../../summaries/value-sources.ts';
import type { BodyAnalysis } from '../body.ts';
import { walkedBack, writesOf } from '../state/flow-writes.ts';

/** An input a value may give back that no caller binds (the banner). */
export type GivenBackInput = Extract<
  Input,
  { readonly kind: 'watched' | 'anyGlobal' | 'givenBack' }
>;

/** What a call of a function whose summary is `summary` may give back (the banner). */
function givenBackBy(summary: Summary): readonly GivenBackInput[] {
  return uniqueInputs(
    summary.result.relations.flatMap(({ input, relation }) =>
      relation === 'aliases' || relation === 'reachedBy' ? givenBackInputs(input) : [],
    ),
  );
}

/** What `input`, related to as a result is or is read out of, gives back: none for an argument's own. */
function givenBackInputs(input: Input): readonly GivenBackInput[] {
  if (input.kind === 'givenBack') {
    return [input];
  }
  const root = rootInput(input);
  if (root.kind === 'invocation' && root.of.kind !== 'witness') {
    return [{ kind: 'givenBack', of: root.of }];
  }
  if (root.kind === 'global' || root.kind === 'anyGlobal') {
    return [{ kind: 'anyGlobal' }];
  }
  return root.kind === 'watched' ? [root] : [];
}

/** What a requirement's call through the `any` values among `args` may give back: what each may. */
export function anyValuesGivenBack(
  analysis: BodyAnalysis,
  args: readonly Argument[],
): readonly GivenBackInput[] {
  return uniqueInputs(
    args.flatMap((argument) =>
      argument.kind === 'value' && analysis.nodes.typeOf(argument.value)?.kind === 'any'
        ? givenBackOf(analysis, argument.value)
        : [],
    ),
  );
}

/**
 * What `value`, a function or `any` value of `analysis`'s body, may give back, in its own inputs:
 * read off the flow alone, never the state at a point.
 */
export function givenBackOf(analysis: BodyAnalysis, value: ValueId): readonly GivenBackInput[] {
  return uniqueInputs(givenBackFrom(analysis, value, new Set()));
}

function givenBackFrom(
  analysis: BodyAnalysis,
  value: ValueId,
  seen: Set<ValueId>,
): readonly GivenBackInput[] {
  if (seen.has(value)) {
    return [];
  }
  seen.add(value);
  const { flow, inputs } = analysis.nodes;
  return [...walkedBack(flow, value, stepsOf(analysis))].flatMap((each) => [
    ...inputs.flatMap((slot) =>
      slot.value === each && isEntry(slot.input) ? [givenBackInput(slot.input)] : [],
    ),
    ...writesOf(flow, each).flatMap((operation) => madeAs(analysis, operation, seen)),
  ]);
}

/**
 * The values `operation` steps back to, its value giving back what they do: what it copies or is
 * read out of, the parts of what it makes but a function, and an argument its call's result is or
 * is read out of, an item of a collection among them (value-sources.ts `sourcesOf`).
 */
function stepsOf(analysis: BodyAnalysis): (operation: Operation) => readonly ValueId[] {
  const reading = {
    flow: analysis.nodes.flow,
    summaryOf: (call: FunctionCall) => analysis.context.calleeSummary(call),
  };
  return (operation) => {
    // Not `BackSteps.made`: `sourcesOf` skips a collection's items, and would step into the
    // captures of a closure, which give back only as its summary says (`madeAs`).
    if (operation.op === 'make') {
      const { kind } = operation.made;
      return kind === 'closure' || kind === 'function' ? [] : operation.parts;
    }
    return sourcesOf(operation, reading).flatMap((source) => stepBack(source, givingBack));
  };
}

/** What a value's sources step back to where it gives back what they do (`stepsOf`). */
const givingBack: BackSteps = {
  part: true,
  made: false,
  iterated: true,
  result: ({ relation }) => relation === 'aliases' || relation === 'reachedBy',
};

/** What the value `operation` makes gives back as it makes it: a closure, a function, an `any`. */
function madeAs(
  analysis: BodyAnalysis,
  operation: Operation,
  seen: Set<ValueId>,
): readonly GivenBackInput[] {
  const { context, nodes } = analysis;
  if (operation.op === 'make' && operation.made.kind === 'closure') {
    const { summary } = analysis.analyzeNested(
      operation.made.function,
      operation.site,
      nodes.typeOf(operation.into),
    );
    const { parts } = operation;
    return givenBackBy(summary).flatMap((input) => {
      if (input.kind !== 'givenBack') {
        return [input];
      }
      const { of } = input;
      const captured = of.kind === 'capture' || of.kind === 'cell' ? parts[of.index] : undefined;
      return captured === undefined ? [] : givenBackFrom(analysis, captured, seen);
    });
  }
  if (operation.op === 'make' && operation.made.kind === 'function') {
    const { call } = operation.made;
    return call.kind === 'function' ? ownGivenBack(context.calleeSummary(call)) : [];
  }
  return context
    .witnessesConvertedBy(nodes.flow, operation)
    .flatMap((call) => ownGivenBack(context.calleeSummary(call)));
}

/** What a function named apart from any call gives back: none of its parameters' own. */
function ownGivenBack(summary: Summary | undefined): readonly GivenBackInput[] {
  return summary === undefined
    ? []
    : givenBackBy(summary).filter((input) => input.kind !== 'givenBack');
}

/** Whether `input` is a value the body holds from its start: a parameter, a capture, its closure. */
function isEntry(input: Input): boolean {
  return input.kind === 'parameter' || input.kind === 'capture' || input.kind === 'self';
}

function givenBackInput(of: Input): GivenBackInput {
  return { kind: 'givenBack', of };
}

function uniqueInputs<Each extends Input>(inputs: readonly Each[]): readonly Each[] {
  return [...new Map(inputs.map((input) => [inputKey(input), input])).values()];
}

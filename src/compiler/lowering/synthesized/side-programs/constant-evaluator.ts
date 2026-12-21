/**
 * The constant evaluator (checker surface/declared/constants/constant-evaluator.ts; §5.1,
 * orm-foundations design §2): a constant's call of a function, lowered into a side program of one
 * call (side-lowering.ts), run by the runner the app gives (definition/runs/side-programs.ts), and
 * what it gave read back as a form (result-forms.ts), or the failure it ended with.
 *
 * - **Lowered while the program is checked**: the checker asks once it checked what the call
 *   reaches, so lowering reads only what it checked.
 * - **Not folded**: what the call gives is read back by the entries the side program numbered, so
 *   each instance keeps its own (tables/folding/).
 * - **Memoized by request**: a side program's run is derived from its Definition, the call and its
 *   arguments among it, so one whose bytes' hash ran before is never run again (the run tables'
 *   hash, a program's identity, leaves its code out, so it can't tell two calls apart); an editor
 *   checking the program again after an edit lowers the call afresh, for its new checker, and reads
 *   back the value it already has. Lowering is cheap next to compiling and running, and a checker's
 *   instances aren't the same objects after an edit, so the hash is the key.
 */

import type { LiveEnd } from '../../../../definition/runs/live-ends.ts';
import type { SideProgramRunner } from '../../../../definition/runs/side-programs.ts';
import { definitionBytes } from '../../../../definition/definition.ts';
import { contentHash } from '../../../../definition/formats/binary-format.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type {
  ConstantEvaluation,
  ConstantEvaluatorOf,
} from '../../../checker/surface/declared/constants/constant-evaluator.ts';
import { type ClosedCall, calledParameters, resultOfCall } from '../../calls/closed-calls.ts';
import { resultForm } from './result-forms.ts';
import { StdLowering } from '../../tables/std/std-lowering.ts';
import { lowerSideProgram } from './side-lowering.ts';

/** The evaluator of every checker it is made for, running each call on `runner`. */
export function constantEvaluatorOf(runner: SideProgramRunner): ConstantEvaluatorOf {
  const ends = new Map<string, LiveEnd | undefined>();
  const std = new StdLowering();
  return (checker) => ({
    evaluate: (instance, args) => {
      const callee: ClosedCall = {
        kind: 'function',
        instance,
        binding: args.map((_, index) => ({ kind: 'argument', index })),
      };
      const side = lowerSideProgram(
        checker,
        (apart) => {
          const { written } = calledParameters(apart, callee);
          return {
            anchor: instance.declaration,
            calls: [
              {
                callee,
                arguments: args.map((form, at) => ({
                  form,
                  type: written[at]?.type ?? unreachable('A constant call binds every parameter.'),
                })),
              },
            ],
          };
        },
        { fold: false, std },
      );
      const { program, lowering } = side;
      const hash = contentHash(definitionBytes(program.definition));
      const end = memo(ends, hash, () => runner.run(program)[0]);
      return evaluation(end, (value) =>
        resultForm(
          lowering,
          program.definition.functionKeys,
          value,
          resultOfCall(lowering, callee),
        ),
      );
    },
  });
}

/** What a call's `end` gives: its value read back by `read`, or its failure. */
function evaluation(
  end: LiveEnd | undefined,
  read: (value: Extract<LiveEnd, { kind: 'finished' }>['value']) => ConstantEvaluation,
): ConstantEvaluation {
  switch (end?.kind) {
    case 'finished':
      return read(end.value);
    case 'failed':
      return { failure: end.failure };
    default:
      return unreachable("A constant's call is simple code, which ends as it returns.");
  }
}

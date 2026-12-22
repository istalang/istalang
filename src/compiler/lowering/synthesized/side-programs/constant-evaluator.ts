/**
 * The constant evaluator (checker surface/declared/constants/constant-evaluator.ts; §5.1,
 * orm-foundations design §2): a constant's call of a function, lowered into a side program of one
 * call (side-lowering.ts), run by the runner the app gives (definition/run/side-programs.ts), and
 * what it gave read back as a form (result-forms.ts), or the failure it ended with.
 *
 * - **Lowered while the program is checked**: lowering asks the checker for each body as it reaches
 *   it, which checks it then, so a call reaching back to the constant computing is a cycle of the
 *   checker's own (5027).
 * - **Not folded**: what the call gives is read back by the entries the side program numbered, so
 *   each instance keeps its own (tables/folding/).
 * - **Memoized by request**: a side program's run is derived from its Definition, the call and its
 *   arguments among it, so it is keyed by its bytes' hash (the run tables' hash, a program's
 *   identity, leaves its code out, so it can't tell two calls apart), but for the line starts past
 *   the last offset its code cites in each module, which no trace reads, so an edit after the code a
 *   call runs runs nothing again (`requestKey`). An editor checking the program again after an edit
 *   lowers the call afresh, for its new checker, and reads back the value it already has. Lowering
 *   is cheap next to compiling and running, and a checker's instances aren't the same objects after
 *   an edit, so the bytes are the key.
 * - **Kept as checking's results are**: the runs are a table of the checker's entries, so the
 *   constant asking for one reads it, the next snapshot takes it over where a constant of its asks
 *   for it again, and one nothing asks for goes with its snapshot. A memo of the evaluator's own,
 *   keyed by the same hash, was rejected: it outlives every snapshot, so an editor's grows by a run
 *   with each edit to what a call runs.
 * - **A reach holding a mistake runs nothing**: only lowering knows every function the call reaches,
 *   those its arguments' values hold among them; so before it names a declaration by its key, and
 *   as it reads each body, before writing any of it, it asks the checker whether everything checked
 *   for the constant holds no error (`CheckedClean`, `LoweringOptions.checkedClean`), and stops at
 *   one that doesn't (`LoweredMistake`), so the call runs nothing. The mistake is reported where it is, and
 *   the call reports nothing more.
 */

import { definitionBytes } from '../../../../definition/definition.ts';
import { contentHash } from '../../../../definition/formats/binary-format.ts';
import type { LiveEnd } from '../../../../definition/run/live-ends.ts';
import type { SideProgram, SideProgramRunner } from '../../../../definition/run/side-programs.ts';
import type { Definition } from '../../../../definition/tables/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type {
  ConstantEvaluation,
  ConstantEvaluator,
  ConstantEvaluatorOf,
} from '../../../checker/surface/declared/constants/constant-evaluator.ts';
import { type ClosedCall, calledParameters, resultOfCall } from '../../calls/closed-calls.ts';
import { LoweredMistake } from '../../declared-types.ts';
import { resultForm } from './result-forms.ts';
import { type LoweredSide, lowerSideProgram } from './side-lowering.ts';

/** The evaluator of every checker it is made for, running each call on `runner`. */
export function constantEvaluatorOf(runner: SideProgramRunner): ConstantEvaluatorOf {
  return (checker, entries) => {
    const runs = entries.table({
      name: 'constant runs',
      compute: (_request: string, program: SideProgram): LiveEnd | undefined =>
        runner.run(program)[0],
    });
    const evaluate: ConstantEvaluator['evaluate'] = (instance, args, checkedClean) => {
      const callee: ClosedCall = {
        kind: 'function',
        instance,
        binding: args.map((_, index) => ({ kind: 'argument', index })),
      };
      const lowered = loweredUnlessMistaken(() =>
        lowerSideProgram(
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
                    type:
                      written[at]?.type ?? unreachable('A constant call binds every parameter.'),
                  })),
                  reads: 'value',
                },
              ],
            };
          },
          { fold: false, checkedClean },
        ),
      );
      if (lowered === undefined) {
        return { reachesMistake: true };
      }
      const { program, lowering } = lowered;
      const end = runs.get(requestKey(program.definition), program);
      return evaluation(end, (value) =>
        resultForm(
          lowering,
          program.definition.functionKeys,
          value,
          resultOfCall(lowering, callee),
        ),
      );
    };
    return { evaluate };
  };
}

/** What `lower` lowers; undefined where it meets code checking found a mistake in. */
function loweredUnlessMistaken(lower: () => LoweredSide): LoweredSide | undefined {
  try {
    return lower();
  } catch (error) {
    if (error instanceof LoweredMistake) {
      return undefined;
    }
    throw error;
  }
}

/**
 * The key a run of `definition` is memoized by: its bytes, each module's line starts cut after the
 * last offset its functions cite there, past which no trace reads them (the banner).
 */
function requestKey(definition: Definition): string {
  const cited = new Map<number, number>();
  for (const each of definition.functions) {
    const spans = each.kind === 'code' ? [each.span, ...each.spans] : [each.span];
    const last = Math.max(...spans.map(({ end }) => end));
    cited.set(each.module, Math.max(cited.get(each.module) ?? 0, last));
  }
  const modules = definition.modules.map((module, index) => ({
    ...module,
    lineStarts: module.lineStarts.filter((start) => start <= (cited.get(index) ?? 0)),
  }));
  return contentHash(definitionBytes({ ...definition, modules }));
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

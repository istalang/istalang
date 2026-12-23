/**
 * A program whose constants call functions, checked with an evaluator a test gives
 * (constant-evaluator.ts): each call it is asked for is recorded, the closed instance by its
 * function's name and its type arguments' text, so a test asserts what checking asked of it.
 */

import { codesIn } from '../../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import type { ConstantData } from '../../../../../foundation/language/values/constant-data.ts';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../../compile.test-kit.ts';
import { constantReadingOf } from '../../../../compile.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import type { Program } from '../../../../program/program.ts';
import type { Checker } from '../../../check.ts';
import type { FunctionInstance } from '../../../surface/calls/witness-closing/index.ts';
import type {
  ConstantEvaluation,
  ConstantEvaluatorOf,
} from '../../../surface/declared/constants/constant-evaluator.ts';
import type { ConstantForm } from '../../../surface/declared/constants/constant-form.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { checkProgram } from '../../../wiring/program/program-checking.ts';

/** A call an evaluator was asked for: its function's name, type arguments and argument forms. */
interface AskedCall {
  readonly name: string;
  readonly typeArguments: readonly string[];
  readonly args: readonly ConstantForm[];
}

/** What an evaluator a test gives answers, for a call it is asked, with the program's checker. */
export type Answer = (
  asked: AskedCall,
  instance: FunctionInstance,
  checker: Checker,
) => ConstantEvaluation;

/** `main`'s program checked with an evaluator answering `answer`: diagnostics, calls asked, values. */
export function checkedWithEvaluator(main: string, answer: Answer, program?: Program) {
  const checked = program ?? stdProgramOf({ 'main.ista': main });
  const asked: AskedCall[] = [];
  const evaluatorOf: ConstantEvaluatorOf = (checker) => ({
    evaluate: (instance, args) => {
      const call = {
        name: instance.declaration.name.text,
        typeArguments: instance.typeArguments.map(typeText),
        args,
      };
      asked.push(call);
      return answer(call, instance, checker);
    },
  });
  checkProgram(checked, { evaluatorOf });
  const { diagnostics } = diagnosedAt(checked, 'main.ista');
  return {
    codes: codesIn(diagnostics),
    messages: diagnostics.map(({ message }) => message),
    asked,
    /** The value of `main`'s constant `name`, as tools read it; undefined where it has none. */
    constantValue: (name: string): ConstantData | undefined => {
      const { value } = constantReadingOf(checked, idOf('main.ista'), name);
      return value.kind === 'computed' ? value.data : undefined;
    },
  };
}

/** An Int's form. */
export function intForm(value: number): ConstantForm {
  return { kind: 'primitive', value: BigInt(value) };
}

/** An Int's data, as tools read it. */
export function intData(value: number): ConstantData {
  return { kind: 'primitive', value: BigInt(value) };
}

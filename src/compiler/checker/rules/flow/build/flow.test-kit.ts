/**
 * What the flow's tests share: the flow of a function written as a test's source.
 */

import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { bodyOf } from '../../../../syntax/tree/index.ts';
import { inFunction } from '../../../check.test-kit.ts';
import type { Checker } from '../../../check.ts';
import type { FlowFunction } from '../../../surface/flow/flow-ir.ts';
import { checkProgram } from '../../../wiring/program/program-checking.ts';

/** The flow of `subject`, the function `body` is written in, after `declarations`. */
export function subjectFlow(body: string, declarations: readonly string[] = []): FlowFunction {
  return checkedSubject([...declarations, inFunction(body)].join('\n')).flow;
}

/** The function `subject` that `source` declares, its flow, and the checker that built it. */
export function checkedSubject(source: string): {
  readonly flow: FlowFunction;
  readonly checker: Checker;
  readonly subject: FunctionDeclaration;
} {
  const program = stdProgramOf({ main: source });
  const checker = checkProgram(program);
  const tree = program.modules.get(idOf('main'))?.tree;
  const subject = tree?.root.items.find(
    (item): item is FunctionDeclaration =>
      item.kind === 'FunctionDeclaration' && item.name.text === 'subject',
  );
  const checked = subject === undefined ? undefined : checker.bodyOf(subject);
  const block = tree === undefined || subject === undefined ? undefined : bodyOf(tree, subject);
  if (subject === undefined || checked === undefined || block === undefined) {
    throw new Error('The subject was never checked.');
  }
  return { flow: checked.flowOf(block, checker), checker, subject };
}

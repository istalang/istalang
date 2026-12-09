/**
 * A function's code, as the rules reading what it runs see it: its body and the defaults its
 * parameters compute (§6.1), each checked as a body of its own, so a call leaving an argument out
 * runs what that default does. A rule asking what a function's code does reads both, here.
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { CheckedBody, FlowChecker } from '../../surface/body/checked-body.ts';
import type { FlowFunction } from '../../surface/flow/flow-ir.ts';

type CodeReader = Pick<CheckerContext, 'bodyOf' | 'defaultsOf'>;

type FlowReader = FlowChecker & CodeReader & Pick<CheckerContext, 'inputs' | 'moduleOf'>;

/** A default's flow, of the parameters before it, and its parameter's position. */
interface DefaultFlow {
  readonly index: number;
  readonly flow: FlowFunction;
}

/** The checked bodies of `declaration`'s code: its body's and its defaults', those it has. */
export function codeBodiesOf(
  checker: CodeReader,
  declaration: FunctionDeclaration,
): readonly CheckedBody[] {
  return [checker.bodyOf(declaration), checker.defaultsOf(declaration)].filter(
    (body) => body !== undefined,
  );
}

/** The flows of `declaration`'s code: its body's, then each default's. */
export function codeFlowsOf(
  checker: FlowReader,
  declaration: FunctionDeclaration,
): readonly FlowFunction[] {
  const body = bodyFlowOf(checker, declaration);
  return [
    ...(body === undefined ? [] : [body]),
    ...defaultsFlows(checker, declaration).map(({ flow }) => flow),
  ];
}

/** The flow of `declaration`'s body, if it has one, as checking built it. */
export function bodyFlowOf(
  checker: FlowReader,
  declaration: FunctionDeclaration,
): FlowFunction | undefined {
  const block = checker.inputs.bodyOf(checker.moduleOf(declaration), declaration);
  return block === undefined ? undefined : checker.bodyOf(declaration)?.flowOf(block, checker);
}

/** The flows of the defaults `declaration`'s parameters or fields compute. */
export function defaultsFlows(
  checker: FlowChecker & CodeReader,
  declaration: FunctionDeclaration,
): readonly DefaultFlow[] {
  const defaults = checker.defaultsOf(declaration);
  if (defaults === undefined) {
    return [];
  }
  return declaration.parameters.flatMap((parameter, index) =>
    parameter.kind === 'Parameter' && parameter.defaultValue !== undefined
      ? [{ index, flow: defaults.flowOf(parameter.defaultValue, checker) }]
      : [],
  );
}

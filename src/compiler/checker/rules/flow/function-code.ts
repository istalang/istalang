/**
 * A function's code, as the rules reading what it runs see it: its body and the defaults its
 * parameters compute (§6.1), each checked as a body of its own, so a call leaving an argument out
 * runs what that default does. A rule asking what a function's code does reads both, here, and
 * the closures a flow makes, whose code it runs or hands on. An extern or a fields function has no
 * body of its own, told by its declaration, so asking never reads a body entry for it.
 *
 * A flow is an entry (`programFlows`): what a rule finds in one names its values, operations and
 * closures by the flow's own objects, so an analysis a later checker takes over must find the flow
 * it was made of there, and one made of a flow built again must be made again. A constant's flow is
 * none (`constantFlow`, rules/lifetimes/declared.ts): its analysis keeps nodes, no flow's objects.
 */

import { isFieldsFunction } from '../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { TopConstant } from '../../../syntax/items.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { CheckedBody, FlowChecker } from '../../surface/body/checked-body.ts';
import type { FlowFunction } from '../../surface/flow/flow-ir.ts';
import type { DefaultFlow, FunctionFlows } from '../../surface/flow/function-flows.ts';

type CodeReader = Pick<CheckerContext, 'bodyOf' | 'defaultsOf'>;

type ConstantReader = Pick<CheckerContext, 'constantBodyOf' | 'contextConstants'>;

type FlowReader = FlowChecker & CodeReader & Pick<CheckerContext, 'inputs' | 'moduleOf'>;

/**
 * Whether `declaration` is written with a body: neither an extern nor a fields function. Read off
 * its declaration, so an edit inside a body leaves what asks alone; a body the parser lost reads
 * as no code, its error reported elsewhere.
 */
export function hasBody(declaration: FunctionDeclaration): boolean {
  return !(declaration.isExtern || isFieldsFunction(declaration));
}

/** The checked bodies of `declaration`'s code: its body's and its defaults', those it has. */
export function codeBodiesOf(
  checker: CodeReader,
  declaration: FunctionDeclaration,
): readonly CheckedBody[] {
  const body = hasBody(declaration) ? checker.bodyOf(declaration) : undefined;
  return [body, checker.defaultsOf(declaration)].filter((each) => each !== undefined);
}

/** Whether `node` is a top-level item declaring a constant with an initializer of its own. */
export function isTopConstant<Node extends { readonly kind: string }>(
  node: Node,
): node is Node & TopConstant {
  return node.kind === 'VariableDeclaration' || node.kind === 'ContextConstantDeclaration';
}

/** The checked initializer of `constant`, a top-level `const`'s or a context constant's. */
export function constantCodeOf(
  checker: ConstantReader,
  constant: TopConstant,
): CheckedBody | undefined {
  return constant.kind === 'ContextConstantDeclaration'
    ? checker.contextConstants.bodyOf(constant)
    : checker.constantBodyOf(constant);
}

/** The flows of `checker`'s functions, each an entry (the banner). */
export function programFlows(checker: FlowReader & Pick<CheckerContext, 'entries'>): FunctionFlows {
  // A precaution: were a flow reached while it is built, its function would read as having no code.
  const bodies = checker.entries.table({
    name: 'body flows',
    compute: (declaration: FunctionDeclaration) => builtBodyFlow(checker, declaration),
    cyclic: { standIn: () => undefined },
  });
  const defaults = checker.entries.table({
    name: 'default flows',
    compute: (declaration: FunctionDeclaration) => builtDefaultFlows(checker, declaration),
    cyclic: { standIn: () => [] },
  });
  return {
    bodyFlowOf: (declaration) => bodies.get(declaration),
    defaultFlowsOf: (declaration) => defaults.get(declaration),
  };
}

/** The flows of `declaration`'s code: its body's, then each default's. */
export function codeFlowsOf(
  checker: FunctionFlows,
  declaration: FunctionDeclaration,
): readonly FlowFunction[] {
  const body = checker.bodyFlowOf(declaration);
  return [
    ...(body === undefined ? [] : [body]),
    ...checker.defaultFlowsOf(declaration).map(({ flow }) => flow),
  ];
}

function builtBodyFlow(
  checker: FlowReader,
  declaration: FunctionDeclaration,
): FlowFunction | undefined {
  const block = hasBody(declaration)
    ? checker.inputs.bodyOf(checker.moduleOf(declaration), declaration)
    : undefined;
  return block === undefined ? undefined : checker.bodyOf(declaration)?.flowOf(block, checker);
}

function builtDefaultFlows(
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

/** The flows of the closures `flow` makes, at any depth. */
export function nestedFlowsOf(flow: FlowFunction): readonly FlowFunction[] {
  return flow.blocks.flatMap(({ operations }) =>
    operations.flatMap((operation) =>
      operation.op === 'make' && operation.made.kind === 'closure'
        ? [operation.made.function, ...nestedFlowsOf(operation.made.function)]
        : [],
    ),
  );
}

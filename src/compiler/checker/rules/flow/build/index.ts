/**
 * Building a checked body's flows (../../../surface/flow/flow-ir.ts): each body view
 * (`CheckedBody`, an instantiation's or a pass's) builds its roots' and its nested functions' the
 * first time each is asked for (`flowsOf`), and keeps them; a body checked again is a new body,
 * with new flows.
 *
 * Every expression is built the same way here, whatever its kind:
 * - An operation that meets a value of type `Never` runs the operands before it and stops (§4.1);
 *   its value, past the stop, is one no operation computes.
 * - The outermost link of an optional chain (§10.4) opens the chain: a link stepping through an
 *   optional goes to the chain's end with `none` where it meets one (expressions/chains.ts).
 * - Its value is a temporary of its own node, or, for a node standing for another (parentheses, a
 *   block expression, a sugar), that other's; where checking fitted it to the type expected there
 *   with a conversion, a copy of that type follows, unless what uses it fits it itself, as a chain's
 *   step does.
 *
 * A read of a variable is a copy of its value at the name, which a block gives as its own value by
 * a copy out of it before its end releases the variable, as lowering moves it.
 *
 * A statement releases the temporaries it computed at its end, unless it leaves; a block, those of
 * its value but the value, after its scope's end (build/builder/scopes.ts).
 */

import { handlerOf } from '../../../../../foundation/structures/kind-table.ts';
import { memo } from '../../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import { chainStepOf } from '../../../../syntax/expressions/access/chains.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { Block, Statement } from '../../../../syntax/statements/index.ts';
import { tailExpressionOf } from '../../../../syntax/statements/readings.ts';
import type { SyntaxNode } from '../../../../syntax/tree/index.ts';
import type { SignatureParameter } from '../../../check.ts';
import type { CheckedBody, FlowChecker } from '../../../surface/body/checked-body.ts';
import type { NestedFunction } from '../../../surface/body/checked-function.ts';
import { isSugar } from '../../../surface/body/sugars.ts';
import type { FlowFunction, ValueId } from '../../../surface/flow/flow-ir.ts';
import { isEmpty } from '../../../types/algebra/questions.ts';
import { mustHold } from '../../../types/type/answers.ts';
import { FlowBuilder } from './builder/flow-builder.ts';
import type { Constructs, FlowInputs } from './builder/flow-inputs.ts';
import { closeChain, openChain, stepTarget } from './expressions/chains.ts';
import { coreFlow, expressionFlows, unitAt } from './expressions/index.ts';
import { bindParameters } from './parts.ts';
import { statementFlows } from './statements.ts';

/**
 * What a body's flows are built from beside the body and the checker asking: its module, how its
 * types read through the instantiation it is read through, and its roots. Only what checking
 * recorded: a body a later revision takes over must not hold the checker that checked it.
 */
export interface FlowSource {
  readonly module: ModuleId;
  readonly concrete: FlowInputs['concrete'];
  readonly roots: readonly FlowRoot[];
}

/** A root a body was checked from: a function's block or a value, and the parameters it sees. */
export interface FlowRoot {
  readonly root: Block | Expression;
  readonly parameters: readonly SignatureParameter[];
}

/**
 * The flows of the body `bodyOf` gives, built from `source`: each root's (a function's body block,
 * a default's value, a constant's initializer) and each nested function's, the first time asked.
 */
export function flowsOf(
  source: FlowSource,
  bodyOf: () => CheckedBody,
): Pick<CheckedBody, 'flowOf' | 'nestedFlowOf'> {
  // A lambda may be both: a constant's initializer, and the function it makes.
  const ofRoots = new WeakMap<FlowChecker, Map<SyntaxNode, FlowFunction>>();
  const ofNested = new WeakMap<FlowChecker, Map<NestedFunction, FlowFunction>>();
  const inputs = (checker: FlowChecker): FlowInputs => ({
    checker,
    module: source.module,
    localBodyOf: (declaration) => checker.blockOf(source.module, declaration),
    concrete: source.concrete,
    body: bodyOf(),
  });
  return {
    flowOf: (root, checker) =>
      memo(
        memo(ofRoots, checker, () => new Map()),
        root,
        () => {
          const { parameters } =
            source.roots.find((each) => each.root === root) ??
            unreachable(`No body was checked from the ${root.kind} at ${root.span.from}.`);
          const builder = new FlowBuilder(inputs(checker), root, constructs);
          bindParameters(builder, parameters);
          if (root.kind === 'Block') {
            enteredWithValues(builder, root);
          }
          const value =
            root.kind === 'Block' ? builder.functionBlock(root) : builder.expression(root);
          return builder.finished(value);
        },
      ),
    nestedFlowOf: (node, checker) =>
      memo(
        memo(ofNested, checker, () => new Map()),
        node,
        () => nestedFlow(inputs(checker), node),
      ),
  };
}

/**
 * The flow of `node`, a lambda or local function of `inputs.body` (§6.4): the values it captures,
 * its own name as the closure it runs as, its parameters, and its body.
 */
function nestedFlow(inputs: FlowInputs, node: NestedFunction): FlowFunction {
  const checked = inputs.body.functionOf(node);
  const builder = new FlowBuilder(inputs, node, constructs, checked?.result);
  for (const { entity, type } of checked?.captures ?? []) {
    builder.captured(entity, type);
  }
  if (node.name !== undefined) {
    builder.ownName(node.name, checked?.type);
  }
  bindParameters(builder, checked?.parameters ?? []);
  enteredWithValues(builder, node);
  if (node.kind === 'Lambda') {
    const { body } = node;
    return builder.finished(
      body.kind === 'Block' ? builder.functionBlock(body) : builder.expression(body),
    );
  }
  const block = inputs.localBodyOf(node);
  return builder.finished(block === undefined ? undefined : builder.functionBlock(block));
}

/**
 * Stops where `run`, a function's body block or a nested function, runs on no path: a parameter
 * holds no value, as an instantiation may make one (surface/body/decisions.ts), so no argument
 * for it is ever there and nothing of the body is lowered.
 */
function enteredWithValues(builder: FlowBuilder, run: Block | NestedFunction): void {
  if (builder.body.decisionOf(run)?.value === false) {
    builder.end({ kind: 'stop' });
  }
}

/**
 * `node`'s value as computed, a temporary of its own node. One an instantiation makes of a type
 * holding no value (Rule 1's emptiness), as a call giving `(Int, Int) & T` with `T = String`, is
 * never there (§4.1), so the route stops past it and nothing reads a part of it: what `stopsAt`
 * records as checked, decided for the instantiation.
 */
function computed(builder: FlowBuilder, node: Expression): ValueId {
  const chain = openChain(builder, node);
  const stops = builder.body.stopsAt(node);
  const value = stops === undefined ? handled(builder, node) : stopped(builder, node, stops);
  if (holdsNoValue(builder, value)) {
    builder.end({ kind: 'stop' });
  }
  return closeChain(builder, node, chain, value);
}

/**
 * Whether `value`, in a body read for an instantiation, is of a type holding no value. As checked,
 * checking decided it already (`stopsAt`), and asking would read types checking is still settling.
 */
function holdsNoValue(builder: FlowBuilder, value: ValueId): boolean {
  const { type } = builder.valueOf(value);
  return (
    builder.body.substitution.size > 0 &&
    type !== undefined &&
    mustHold(isEmpty(type, builder.inputs.checker.typeRules), 'fails')
  );
}

/** `node`'s value as its construct's handler computes it, sugar through the core it stands for. */
function handled(builder: FlowBuilder, node: Expression): ValueId {
  return isSugar(node) ? coreFlow(builder, node) : handlerOf(expressionFlows, node)(builder, node);
}

/**
 * `node`, an operation stopped by the last of `operands`: they run, then the route stops. Its step
 * target runs as a chain link, so a `?.` over a value that is only ever `none` still goes to the
 * chain's end, and only the path past it stops.
 */
function stopped(builder: FlowBuilder, node: Expression, operands: readonly Expression[]): ValueId {
  const target = chainStepOf(node)?.target;
  for (const operand of operands) {
    if (operand === target) {
      stepTarget(builder, node, operand);
    } else {
      builder.expression(operand);
    }
  }
  builder.end({ kind: 'stop' });
  // Past the stop, no path reaches: no operation computes its value.
  return builder.temporaryOf(node);
}

const constructs: Constructs = {
  expression: (builder, node) => builder.fit(node, computed(builder, node)),
  unfitted: computed,
  statement: (builder, node) => {
    if (node.kind === 'Invalid') {
      return;
    }
    const { temporaries } = builder.temporariesIn(() =>
      handlerOf(statementFlows, node as Statement)(builder, node as Statement),
    );
    if (!leaves(node)) {
      builder.scopes.release(builder.scopes.claim(temporaries), node);
    }
  },
  block: (builder, node) => {
    const { result: value, temporaries } = builder.temporariesIn(() =>
      builder.scopes.inScope(node, () => builder.owned(blockValue(builder, node), node)),
    );
    const others = temporaries.filter((temporary) => temporary !== value);
    builder.scopes.release(builder.scopes.claim(others), node);
    return value;
  },
  functionBlock: blockValue,
};

/** `node`'s statements, and the value its tail gives, or `Unit`, fitted as checked (§11.1). */
function blockValue(builder: FlowBuilder, node: Block): ValueId {
  const tail = tailExpressionOf(node);
  const leading = tail === undefined ? node.statements : node.statements.slice(0, -1);
  for (const statement of leading) {
    builder.statement(statement);
  }
  return tail === undefined ? unitAt(builder, node) : builder.expression(tail);
}

/** Whether `node` never ends where it stands, leaving its temporaries to what it goes to. */
function leaves(node: Statement): boolean {
  return node.kind === 'Return' || node.kind === 'Break' || node.kind === 'Continue';
}

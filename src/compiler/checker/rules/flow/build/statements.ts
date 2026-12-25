/**
 * Declarations bind names into lexical scopes. An assignment evaluates its value once, then
 * writes each named place in order. Wildcards discard the corresponding part. An early drop
 * releases the named variable, and a loop exit releases the nested scopes it leaves (§16).
 */

import type { Handlers } from '../../../../../foundation/structures/kind-table.ts';
import { unparenthesized } from '../../../../syntax/expressions/index.ts';
import type {
  Assignment,
  Block,
  Statement,
  VariableDeclaration,
} from '../../../../syntax/statements/index.ts';
import type { While } from '../../../../syntax/statements/loops.ts';
import { droppedName } from '../../../../syntax/statements/readings.ts';
import { type AssignedPart, isKeyedFit } from '../../../surface/body/checked-fit.ts';

import type { BlockId, ValueId } from '../../../surface/flow/flow-ir.ts';
import type { FlowBuilder } from './builder/flow-builder.ts';
import { guarded } from './expressions/control.ts';
import { closureOf, unitAt } from './expressions/index.ts';
import { resolvedCall } from './implicit-calls.ts';
import { fieldLoop, targetsLoop } from './loops.ts';
import { bindTargets, narrowedStep, readAlong } from './parts.ts';
import { enterAssigned } from './places.ts';

function declaration(builder: FlowBuilder, node: VariableDeclaration): void {
  const variable = node.isTransient ? transientVariable(builder, node) : undefined;
  if (variable !== undefined) {
    transient(builder, node, variable);
    return;
  }
  const value = builder.expression(node.initializer);
  bindTargets(builder, node, value);
}

/** The variable a transient declares, its one name's; undefined where checking found none. */
function transientVariable(builder: FlowBuilder, node: VariableDeclaration): ValueId | undefined {
  const [binding, ...rest] = builder.body.targetsOf(node);
  const entity =
    binding === undefined || rest.length > 0 ? undefined : builder.entityOf(binding.name);
  return entity === undefined ? undefined : builder.variable(entity);
}

/** A transient's `variable`, shared from a call it is nested in, or made by its initializer. */
function transient(builder: FlowBuilder, node: VariableDeclaration, variable: ValueId): void {
  const [shared, unmade] = builder.branch({ kind: 'transient', variable }) as [BlockId, BlockId];
  builder.resumeIn(unmade);
  const { made } = builder.claimedIn(() =>
    bindTargets(builder, node, builder.expression(node.initializer)),
  );
  builder.scopes.releaseMade(made, node);
  builder.continueIn(shared);
}

function assignment(builder: FlowBuilder, node: Assignment): void {
  const stops = builder.body.stopsAt(node);
  if (stops !== undefined) {
    for (const operand of stops) {
      builder.expression(operand);
    }
    builder.end({ kind: 'stop' });
    return;
  }
  const parts = builder.body.assignedOf(node);
  const [only] = parts;
  if (node.operator !== '=' && only !== undefined) {
    compound(builder, node, only);
    return;
  }
  const value = builder.expression(node.value);
  const [target] = node.targets;
  const call = builder.body.resolved.get(node);
  if (call !== undefined && target !== undefined) {
    // An element the value chose what writes (§10.2): the assignment is that call.
    enterAssigned(builder, target, call).write(value);
    return;
  }
  for (const part of parts) {
    const place = enterAssigned(builder, part.target);
    const given = readAlong(builder, value, part.path, part.target);
    place.write(fitted(builder, part, given));
  }
}

/**
 * `x op= v` at its one place: read before `v` is computed and fitted to the operator's parameter,
 * the operator's function called on the two, its result written back as checking fitted it.
 */
function compound(builder: FlowBuilder, node: Assignment, only: AssignedPart): void {
  const place = enterAssigned(builder, only.target);
  const step = narrowedStep(builder, unparenthesized(only.target));
  // A value narrowing narrowed is read as it reads there, and written whole.
  const read =
    step === undefined ? place.read() : readAlong(builder, place.read(), [step], only.target);
  const current = builder.fit(only.target, read);
  const value = builder.expression(node.value);
  const call = builder.body.resolved.get(node);
  const into = builder.temporary(node, only.type);
  const result = resolvedCall(builder, call, { site: node, passed: [current, value], into });
  place.write(fitted(builder, only, result));
}

/**
 * `value`, a part of an assignment's value, converted as checking fitted it to its place: into a
 * field a key naming several gives, of the type of the place the key names, which is what the
 * fits are read against; a target inside a destructuring pattern has no type of its own.
 */
function fitted(builder: FlowBuilder, part: AssignedPart, value: ValueId): ValueId {
  return isKeyedFit(part.fits)
    ? builder.copied(part.target, value, {
        to: builder.body.typeOf(part.target),
        fit: part.fits,
      })
    : builder.converted(part.target, value, part.fits, part.type);
}

/**
 * A `while`: each pass a scope of its own, its condition's bindings in it, ended on the path that
 * leaves the loop as on the one going round.
 */
function whileLoop(builder: FlowBuilder, node: While): void {
  const top = builder.newBlock();
  const exit = builder.newBlock();
  builder.continueIn(top);
  builder.scopes.withExits(node, exit, top, () => {
    guarded(builder, {
      scope: node,
      condition: node.condition,
      body: () => effectBlock(builder, node.body),
      leave: () => builder.end({ kind: 'goto', to: top }),
    });
    builder.end({ kind: 'goto', to: exit });
  });
  builder.resumeIn(exit);
}

/** A body run for what it does, a loop's: every statement, in its scope. */
function effectBlock(builder: FlowBuilder, node: Block): void {
  builder.scopes.inScope(node, () => {
    for (const statement of node.statements) {
      builder.statement(statement);
    }
  });
}

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
export const statementFlows: Handlers<FlowBuilder, Statement, [], void> = {
  ExpressionStatement: (builder, node) => {
    builder.expression(node.expression);
  },
  VariableDeclaration: declaration,
  FunctionDeclaration: (builder, node) => {
    const entity = builder.entityOf(node.name);
    const closure = closureOf(builder, node);
    if (entity !== undefined) {
      const variable = builder.variable(entity);
      builder.emit({ op: 'copy', site: node.name, into: variable, from: closure, fit: undefined });
      builder.scopes.declare(variable);
    }
  },
  Assignment: assignment,
  Return: (builder, node) => {
    const value = node.value === undefined ? unitAt(builder, node) : builder.expression(node.value);
    builder.end({ kind: 'return', value, site: node });
  },
  Break: (builder, node) => builder.scopes.exit(builder.body.labels.exitOf(node), 'break', node),
  Continue: (builder, node) =>
    builder.scopes.exit(builder.body.labels.exitOf(node), 'continue', node),
  For: (builder, node) => targetsLoop(builder, node, node, () => effectBlock(builder, node.body)),
  FieldLoop: (builder, node) =>
    fieldLoop(builder, node, node, () => {
      effectBlock(builder, node.body);
    }),
  While: whileLoop,
  Drop: (builder, node) => {
    const value = builder.expression(node.value);
    const name = droppedName(node);
    const entity = name === undefined ? undefined : builder.entityOf(name);
    if (entity !== undefined) {
      const dropped = builder.named(entity, builder.valueOf(value).type);
      builder.emit({
        op: 'release',
        site: node,
        values: [dropped],
        namedReads: [],
        reason: 'drop',
      });
    }
  },
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

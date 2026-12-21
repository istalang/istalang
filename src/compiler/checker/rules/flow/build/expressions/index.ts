/**
 * What each kind of expression adds to a flow (../index.ts builds each through here), in a table
 * exhaustive by kind, so a new kind can't be built unnoticed. Constructs with more to them have
 * modules of their own beside this one.
 *
 * - A literal is the constant it writes (`literalForm`).
 * - A name is a copy out of its variable, a global's value, a function named as a value, a variant
 *   without fields, a struct without fields written bare (§5.2), its type arguments given or not,
 *   or a member parameter over literal types, the value its type holds once instantiated (§8.1).
 * - A field read is a `read` of its part; `*x` and `x->` read what is behind the handle.
 * - A lambda is a closure made of what it captures, of a function built of its own.
 */

import type { Handlers } from '../../../../../../foundation/structures/kind-table.ts';
import { namesTypeParameter } from '../../../../../binder/entities/index.ts';
import type { FunctionDeclaration } from '../../../../../syntax/declarations/functions.ts';
import type { Index, MemberAccess } from '../../../../../syntax/expressions/access/index.ts';
import type { Lambda } from '../../../../../syntax/expressions/closures/lambdas.ts';
import type { Expression } from '../../../../../syntax/expressions/index.ts';
import type { Literal } from '../../../../../syntax/expressions/literals/literals.ts';
import type { TupleElement } from '../../../../../syntax/expressions/literals/tuples.ts';
import type { Block, Return } from '../../../../../syntax/statements/index.ts';
import type { Identifier } from '../../../../../syntax/tree/node.ts';
import { entityInBody } from '../../../../surface/body/chosen-names.ts';
import type { CoreExpression, Sugar } from '../../../../surface/body/sugars.ts';
import { literalForm, unitForm } from '../../../../surface/declared/constants/literal-forms.ts';
import type { Part, ValueId } from '../../../../surface/flow/flow-ir.ts';
import { unitType } from '../../../../types/type/primitives.ts';
import type { FlowBuilder } from '../builder/flow-builder.ts';
import { resolvedCall } from '../implicit-calls.ts';
import { narrowedRead, narrowedStep, readAlong } from '../parts.ts';
import { partOfField } from '../places.ts';
import { madeVariant } from '../variants.ts';
import { callFlow } from './calls.ts';
import { stepTarget } from './chains.ts';
import { binaryFlow, ifFlow, isFlow, matchFlow, unaryFlow } from './control.ts';
import {
  arrayLiteral,
  comprehension,
  fieldComprehension,
  mapLiteral,
  structLiteral,
} from './literals.ts';
import { memberValue } from './member-values.ts';
import { propagateErr, propagateNone } from './propagation.ts';
import { awaitFlow, selectFlow } from './waits.ts';

/** The constant `node` writes; unknown where checking found its type no duration's. */
function literal(builder: FlowBuilder, node: Literal): ValueId {
  const form = literalForm(node, builder.body.typeOf(node));
  return form === undefined
    ? unknown(builder, node)
    : builder.compute(builder.temporaryOf(node), node, { kind: 'constant', form });
}

/** What checking found a mistake in: its parts run, and what it gives is unknown. */
function unknown(builder: FlowBuilder, node: Expression, operands: readonly ValueId[] = []) {
  const into = builder.temporaryOf(node);
  builder.emit({ op: 'unknown', site: node, into, operands });
  return into;
}

/** A sugar's value: its core's, which checking checked in its place; none where it refused it. */
export function coreFlow(builder: FlowBuilder, node: Sugar): ValueId {
  const core = builder.body.coreOf(node);
  return core === undefined ? unknown(builder, node) : builder.unfitted(core);
}

/**
 * What `name` denotes, read as the value of `read` (the name, or a namespace's member qualifying
 * it): a function named as a value, recorded at `read`, a variable of the body, a global, a
 * variant without fields, or a type that holds one value: a member parameter over literal types,
 * the literal an instantiation makes it (§8.1), or a struct without fields.
 */
function named(builder: FlowBuilder, name: Identifier, read: Identifier | MemberAccess): ValueId {
  const call = builder.body.functionValues.get(read);
  if (call !== undefined) {
    const into = builder.temporaryOf(read);
    builder.emit({ op: 'make', site: read, into, made: { kind: 'function', call }, parts: [] });
    return into;
  }
  const entity = entityInBody(builder.inputs, name);
  if (namesTypeParameter(entity)) {
    return builder.compute(builder.temporaryOf(read), read, { kind: 'typeValue' });
  }
  if (entity?.kind === 'type') {
    return bareStruct(builder, read);
  }
  if (entity?.kind === 'variant' || entity?.kind === 'variants') {
    const type = builder.body.typeOf(read);
    const into = builder.temporaryOf(read);
    return madeVariant(builder, { site: read, type, name: name.text }, [], into);
  }
  if (entity?.kind !== 'variable') {
    return unknown(builder, read);
  }
  const step = narrowedStep(builder, read);
  if (step === undefined) {
    const type = builder.body.typeOf(read);
    return builder.read(builder.named(entity, type), read, type);
  }
  // A name narrowing narrowed reads what its value holds there (proposal 19, Rule 2).
  const whole = builder.read(builder.named(entity, step.union), read, step.union);
  return readAlong(builder, whole, [step], read);
}

/** A struct without fields written bare, with type arguments or not (§5.2): a value of its own. */
function bareStruct(builder: FlowBuilder, node: Expression): ValueId {
  const into = builder.temporaryOf(node);
  builder.emit({ op: 'make', site: node, into, made: { kind: 'struct', fields: [] }, parts: [] });
  return into;
}

/** `a.b`: a field read, a getter's call (§5.2), or what a namespace's or a type's member names. */
function memberAccess(builder: FlowBuilder, node: MemberAccess): ValueId {
  const { checker, module } = builder.inputs;
  const member = checker.bindings.entityOf(module, node.member);
  if (member !== undefined || builder.body.functionValues.has(node)) {
    return named(builder, node.member, node);
  }
  // A member checking found no field for: its target runs all the same.
  return (
    memberValue(builder, { link: node, access: node }, () => builder.temporaryOf(node)) ??
    unknown(builder, node, [builder.expression(node.target)])
  );
}

/** The part `part` of what `node`'s step works on, as narrowing narrowed it there. */
function readPart(builder: FlowBuilder, node: TupleElement, part: Part): ValueId {
  const target = stepTarget(builder, node, node.target);
  return narrowedRead(
    builder,
    node,
    () => builder.temporaryOf(node),
    (into) => builder.emit({ op: 'read', site: node, into, from: target, part }),
  );
}

/** `a[k]`: the call of the container's `op_index`, or the field a key names. */
function index(builder: FlowBuilder, node: Index): ValueId {
  const container = stepTarget(builder, node, node.target);
  const key = builder.expression(node.index);
  const read = builder.body.fieldReadOf(node);
  const into = builder.temporaryOf(node);
  if (read !== undefined) {
    const part = partOfField(builder, read, key);
    builder.emit({ op: 'read', site: node, into, from: container, part });
    return into;
  }
  const passed = [container, key].map((value) => ({ kind: 'value', value }) as const);
  resolvedCall(builder, builder.body.resolved.get(node), { site: node, passed, into });
  return into;
}

/**
 * The closure of a lambda or local function: a function built of its own, from the parameters it
 * takes, the variables it captures and its own name, the closure it runs as, made of the captured
 * variables' values here.
 */
export function closureOf(builder: FlowBuilder, node: Lambda | FunctionDeclaration): ValueId {
  const captures = builder.body.functionOf(node)?.captures ?? [];
  const into = builder.temporary(node, builder.body.functionOf(node)?.type);
  builder.emit({
    op: 'make',
    site: node,
    into,
    made: { kind: 'closure', function: builder.body.nestedFlowOf(node, builder.inputs.checker) },
    parts: captures.map(({ entity }) => builder.variable(entity)),
  });
  return into;
}

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
export const expressionFlows: Handlers<FlowBuilder, CoreExpression, [], ValueId> = {
  Identifier: (builder, node) => named(builder, node, node),
  IntegerLiteral: literal,
  FloatLiteral: literal,
  DurationLiteral: literal,
  StringLiteral: literal,
  BooleanLiteral: literal,
  NoneLiteral: literal,
  ArrayLiteral: arrayLiteral,
  MapLiteral: mapLiteral,
  Comprehension: comprehension,
  FieldComprehension: fieldComprehension,
  Tuple: (builder, node) => {
    const parts = node.elements.map((element) => builder.expression(element));
    const into = builder.temporaryOf(node);
    builder.emit({ op: 'make', site: node, into, made: { kind: 'tuple' }, parts });
    return into;
  },
  Parenthesized: (builder, node) => builder.expression(node.expression),
  // Its operand is fitted to the type written, as checking fitted it (../index.ts `expression`).
  Upcast: (builder, node) => builder.expression(node.expression),
  StructLiteral: structLiteral,
  NewStructLiteral: structLiteral,
  Lambda: closureOf,
  Call: callFlow,
  TypeApplication: (builder, node) => {
    const call = builder.body.functionValues.get(node);
    const { target } = node;
    const name = target.kind === 'MemberAccess' ? target.member : target;
    const entity = name.kind === 'Identifier' ? entityInBody(builder.inputs, name) : undefined;
    if (call === undefined && entity?.kind === 'type') {
      return bareStruct(builder, node);
    }
    if (call === undefined) {
      return unknown(builder, node, [builder.expression(target)]);
    }
    const into = builder.temporaryOf(node);
    builder.emit({ op: 'make', site: node, into, made: { kind: 'function', call }, parts: [] });
    return into;
  },
  // `&x` passes a place only as an argument (calls.ts); anywhere else checking refused it.
  Reference: (builder, node) => unknown(builder, node, [builder.expression(node.expression)]),
  MemberAccess: memberAccess,
  TupleElement: (builder, node) => readPart(builder, node, { kind: 'step', step: node.element }),
  Index: index,
  Propagate: (builder, node) => {
    const operand = builder.expression(node.operand);
    const propagation = builder.body.propagationOf(node);
    if (propagation === undefined) {
      return unknown(builder, node, [operand]);
    }
    if (propagation.kind === 'present') {
      return operand;
    }
    return propagation.kind === 'err'
      ? propagateErr(builder, node, operand)
      : propagateNone(builder, node, operand);
  },
  Dereference: (builder, node) => {
    const handle = stepTarget(builder, node, node.operand);
    const into = builder.temporaryOf(node);
    builder.emit({ op: 'read', site: node, into, from: handle, part: { kind: 'behind' } });
    return into;
  },
  Unary: unaryFlow,
  Await: awaitFlow,
  Binary: binaryFlow,
  Is: isFlow,
  BlockExpression: (builder, node) => builder.block(node.block),
  If: ifFlow,
  Match: matchFlow,
  Select: selectFlow,
  Missing: (builder, node) => unknown(builder, node),
  Invalid: (builder, node) => unknown(builder, node),
};

/** The `Unit` a block with no tail or a bare `return` gives, fitted as checking fitted it there. */
export function unitAt(builder: FlowBuilder, site: Block | Return): ValueId {
  return builder.fit(site, builder.constant(site, unitType, unitForm));
}
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

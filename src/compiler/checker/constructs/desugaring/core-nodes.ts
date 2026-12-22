/**
 * The nodes a desugaring builds its core of, beside the written ones it reuses
 * (../../contexts/synthesized.ts): each takes the span of the code it stands for and the origin it
 * is built as.
 *
 * - A name of the prelude's is bound to its declaration, whatever a local name shadows (§7.1).
 * - A value the core computes once is held in a `const` the desugaring declares and binds, read
 *   wherever the core needs it, in the order the sugar computes it. Its name stands where the sugar
 *   says, so what sees it is decided by where names are declared (constructs/closures/
 *   functions.ts), as for a written one; each read is a node of its own, at the span of the value
 *   it holds. A core declaring constants is a block expression (§10.1), its value last.
 */

import {
  languageModules,
  type WellKnownDeclaration,
} from '../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { synthesizedVariable } from '../../../binder/entities/variables.ts';
import type { Call, CallArgument } from '../../../syntax/expressions/calls/index.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { StringLiteral } from '../../../syntax/expressions/literals/literals.ts';
import type { StructLiteral } from '../../../syntax/expressions/structs/index.ts';
import type { VariableDeclaration } from '../../../syntax/statements/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import { bound, type Origin, synthesized } from '../../contexts/synthesized.ts';
import type { CoreExpression } from '../../surface/body/sugars.ts';

/** A constant built for a sugar: its declaration, and a read of it. */
export interface HeldConstant {
  readonly declaration: VariableDeclaration;
  /** A read of the constant, a node of its own, built as `origin` says. */
  readonly read: (origin: Origin) => Identifier;
}

/** A constant holding `value`, its name standing at `at`, declared as `origin` says. */
export function heldConstant(value: Expression, at: AnchoredSpan, sugar: Origin): HeldConstant {
  const origin = { ...sugar, standsFor: value };
  const text = value.kind === 'Identifier' ? value.text : 'value';
  const name = synthesized(origin, { kind: 'Identifier', span: at, text } as const);
  const pattern = synthesized(origin, {
    kind: 'NamePattern',
    span: at,
    path: [name],
    typeArguments: [],
  } as const);
  const declaration = synthesized(origin, {
    kind: 'VariableDeclaration',
    span: value.span,
    isTransient: false,
    isMutable: false,
    targets: [pattern],
    type: undefined,
    initializer: value,
  } as const);
  const entity = synthesizedVariable(name, declaration);
  bound(name, entity);
  return {
    declaration,
    read: (reading) =>
      bound(
        synthesized({ ...reading, standsFor: value }, {
          kind: 'Identifier',
          span: value.span,
          text,
        } as const),
        entity,
      ),
  };
}

/** `value` computed after `constants` are, as one block expression at `span`. */
export function afterConstants(
  constants: readonly VariableDeclaration[],
  value: Expression,
  span: AnchoredSpan,
  origin: Origin,
): CoreExpression {
  const tail = synthesized(origin, {
    kind: 'ExpressionStatement',
    span: value.span,
    expression: value,
  } as const);
  const block = synthesized(origin, { kind: 'Block', span, statements: [...constants, tail] });
  return synthesized(origin, { kind: 'BlockExpression', span, block } as const);
}

/** `callee(args…)` at `span`. */
export function callOf(
  origin: Origin,
  span: AnchoredSpan,
  callee: Expression,
  args: readonly CallArgument[],
): Call {
  return synthesized(origin, {
    kind: 'Call',
    span,
    callee,
    isOptional: false,
    arguments: args,
    trailing: undefined,
  });
}

/** The prelude's `name` at `span`, bound to its declaration. */
export function preludeName(
  context: BodyContext,
  origin: Origin,
  name: string,
  span: AnchoredSpan,
): Identifier {
  return (
    stdName(context, origin, { role: languageModules.prelude, name }, span) ??
    unreachable(`The prelude declares '${name}'.`)
  );
}

/** A well-known name, bound through its module role even when a caller shadows the spelling. */
export function stdName(
  context: BodyContext,
  origin: Origin,
  declaration: WellKnownDeclaration,
  span: AnchoredSpan,
): Identifier | undefined {
  const entity = context.checker.wellKnownEntity(declaration);
  return entity === undefined
    ? undefined
    : bound(
        synthesized(origin, { kind: 'Identifier', span, text: declaration.name } as const),
        entity,
      );
}

/** Constructs the named struct at the sugar's span using ordinary field-initializer rules. */
export function structLiteralOf(
  origin: Origin,
  name: Identifier,
  items: StructLiteral['items'],
): StructLiteral {
  const { span } = name;
  const type = synthesized(origin, {
    kind: 'NamedType',
    span,
    path: [name],
    typeArguments: [],
  } as const);
  return synthesized(origin, { kind: 'StructLiteral', span, type, items });
}

/** The String `value` at `span`. */
export function stringOf(origin: Origin, span: AnchoredSpan, value: string): StringLiteral {
  return synthesized(origin, { kind: 'StringLiteral', span, value });
}

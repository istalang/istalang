/**
 * Block lambdas (§6.5), a trailing lambda written as a block, `g { … }` or `g f(x)`: a lambda
 * declaring no parameters, which takes the ones the function type it is expected as has.
 *
 * - With exactly one, it is the block's `it`, the variable binding made for the block and defined
 *   in no scope (binder `implicitParameterOf`); with none or several, the block ignores them, so it
 *   binds no `it`, which then means what it means outside, as in Kotlin.
 * - A use of `it` is chosen here, as it is checked (`implicitParameterUse`): the innermost block
 *   around it binding `it`, past any nearer declaration of `it`, takes it, and an `it` declared
 *   outside it is the hiding error; a use no block binds and nothing declares is reported with
 *   what the innermost block takes.
 * - While a call chooses its function, a block takes a function type of any number of parameters,
 *   but exactly one where it uses an `it` nothing else could mean (`blockAccepts`), so a
 *   candidate's arity is never guessed from a block's body alone.
 */

import type { Entity } from '../../../binder/entities.ts';
import { implicitParameterName } from '../../../binder/entities.ts';
import { type BlockLambda, isBlockLambda } from '../../../syntax/expressions/lambdas.ts';
import type { Parameter } from '../../../syntax/expressions/parameters.ts';
import { fieldChildrenOf, type SyntaxNode } from '../../../syntax/tree/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import { encloses, startOf } from '../../../syntax/tree/positions.ts';
import type { SignatureParameter } from '../../check.ts';
import type { BlockFrame, BodyContext, FunctionFrame } from '../../contexts/body-context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { Admits } from '../../types/fitting/expected.ts';
import { expectedFunction } from '../../types/fitting/expected.ts';
import type { ParameterSlots } from './nested-functions.ts';

/** The parameters `block` takes where its position gives `slots`: its `it`, or ones it ignores. */
export function blockParameters(
  context: BodyContext,
  block: BlockLambda,
  slots: ParameterSlots | undefined,
): { readonly parameters: readonly SignatureParameter[]; readonly frame: BlockFrame } {
  const taken = slots?.parameters ?? [];
  const implicit =
    taken.length === 1
      ? context.checker.bindings.implicitParameterOf(context.module, block)
      : undefined;
  const parameters = taken.map(({ type, reference }, index) => ({
    node: implicit?.owner.kind === 'Parameter' ? implicit.owner : ignoredParameter(block, index),
    type,
    reference,
    rest: undefined,
  }));
  return { parameters, frame: { implicit, arity: taken.length } };
}

/**
 * Which function types `block` can take while a call chooses its function: any with fixed
 * parameters, exactly one where it uses an `it` nothing else could mean.
 */
export function blockAccepts(context: BodyContext, block: BlockLambda): Admits {
  const needsOne = usesUnclaimedIt(context, block);
  return (expected) => {
    const shape = expectedFunction(expected);
    return (
      shape !== undefined &&
      shape.pack === undefined &&
      (!needsOne || shape.parameters.length === 1)
    );
  };
}

/**
 * What the use `name` of `it` denotes (§6.5), chosen and recorded as the body is checked: the
 * innermost block around it binding `it`, else what binding found, reporting an `it` it hides, or
 * one nothing declares.
 */
export function implicitParameterUse(context: BodyContext, name: Identifier): Entity | undefined {
  const bound = context.checker.bindings.entityOf(context.module, name);
  const frames = [...context.functions.frames].reverse();
  for (const [index, frame] of frames.entries()) {
    if (bound !== undefined && declaresWithin(bound, frame)) {
      return bound;
    }
    const implicit = frame.block?.implicit;
    if (implicit !== undefined) {
      // An enclosing block's `it` is reachable from here too, as a declared one is.
      const outer = frames.slice(index + 1).some((each) => each.block?.implicit !== undefined);
      if (bound !== undefined || outer) {
        context.report(checkerDiagnostics.itHides(name.span));
      }
      context.recordChosen(name, implicit);
      return implicit;
    }
  }
  const innermost = frames.find((frame) => frame.block !== undefined)?.block;
  if (bound === undefined && innermost !== undefined) {
    context.report(checkerDiagnostics.itUnbound(name.span, innermost.arity));
  }
  return bound;
}

/** Whether `name` is a use of `it`, which checking may choose a block's parameter for. */
export function mayBeImplicit(name: Identifier): boolean {
  return name.text === implicitParameterName;
}

/** Whether `entity` is declared inside `frame`'s function, nearer a use there than its block. */
function declaresWithin(entity: Entity, frame: FunctionFrame): boolean {
  return (
    entity.kind === 'variable' &&
    frame.reach !== undefined &&
    encloses(frame.reach, entity.name.span)
  );
}

/**
 * Whether `block` uses an `it` nothing else could mean: one written in it, outside the blocks
 * nested in it, which would claim it first, that nothing declares and no block around it binds.
 */
function usesUnclaimedIt(context: BodyContext, block: BlockLambda): boolean {
  if (context.functions.frames.some((frame) => frame.block?.implicit !== undefined)) {
    return false;
  }
  const { bindings } = context.checker;
  return itUses(block.body).some((use) => bindings.entityOf(context.module, use) === undefined);
}

/**
 * The uses of `it` under `node`, but inside the block lambdas nested in it; a member's or an
 * argument's name is no use.
 */
function itUses(node: SyntaxNode): readonly Identifier[] {
  switch (node.kind) {
    case 'Identifier':
      return mayBeImplicit(node) ? [node] : [];
    case 'Lambda':
      return isBlockLambda(node) ? [] : itUses(node.body);
    case 'MemberAccess':
      return itUses(node.target);
    case 'NamedArgument':
      return itUses(node.value);
    default:
      return fieldChildrenOf(node).flatMap(itUses);
  }
}

const ignored = new WeakMap<BlockLambda, Parameter[]>();

/**
 * The parameter at `index` a block ignores, taking none of it: named `_` at the block's start,
 * the same node for every check of it.
 */
function ignoredParameter(block: BlockLambda, index: number): Parameter {
  const parameters = ignored.get(block) ?? [];
  ignored.set(block, parameters);
  const span = startOf(block.span);
  parameters[index] ??= {
    kind: 'Parameter',
    span,
    isRest: false,
    name: { kind: 'Identifier', span, text: '_' },
    pattern: undefined,
    type: undefined,
    defaultValue: undefined,
  };
  return parameters[index];
}

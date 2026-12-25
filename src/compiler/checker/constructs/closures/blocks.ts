/**
 * Block lambdas (§6.5), a trailing lambda written as a block, `g { … }` or `g f(x)`: a lambda
 * declaring no parameters, which takes the ones the function type it is expected as has.
 *
 * - Where that type takes a context (§6.1), the block takes it too, hidden, and provides its fields
 *   to the calls in it, as `Using{g: x} { … }` provides `g` (provided-contexts.ts).
 * - With exactly one, it is the block's `it`, the variable binding made for the block and defined
 *   in no scope (binder `implicitParameterOf`); with none or several, the block ignores them, so it
 *   binds no `it`, which then means what it means outside, as in Kotlin.
 * - A use of `it` is chosen here, as it is checked (`implicitParameterUse`): the innermost block
 *   around it binding `it`, past any nearer declaration of `it`, takes it, and an `it` declared
 *   outside it is the hiding error; a use no block binds and nothing declares is reported with
 *   what the innermost block takes.
 * - While a call chooses its function, a block takes a function type of any number of parameters,
 *   but exactly one where it uses an `it` nothing else could mean (`blockAccepts`), so a
 *   candidate's arity is never guessed from a block's body alone; a type a call is still finding a
 *   part of may be anything.
 */

import {
  namesImplicitParameter,
  unwrittenParameter,
} from '../../../binder/entities/implicit-parameters.ts';
import type { Entity } from '../../../binder/entities/index.ts';
import { type BlockLambda, isBlockLambda } from '../../../syntax/expressions/closures/lambdas.ts';
import type { SyntaxNode } from '../../../syntax/tree/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import { encloses } from '../../../syntax/tree/span-order.ts';
import { fieldChildrenOf } from '../../../syntax/tree/traversal.ts';
import type { NestedParameter } from '../../check.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import {
  type BlockFrame,
  type FunctionFrame,
  nearestFrame,
} from '../../contexts/body/function-frames.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { ContextParameter } from '../../surface/declared/parameters.ts';
import { expectedFunction } from '../../types/fitting/expected/index.ts';
import type { Admits } from '../../types/fitting/expected/member-taken.ts';
import { lambdaContext, type ParameterSlots } from './nested-functions.ts';

/** The parameters `block` takes where its position gives `slots`: its `it`, or ones it ignores. */
export function blockParameters(
  context: BodyContext,
  block: BlockLambda,
  slots: ParameterSlots | undefined,
): {
  readonly parameters: readonly NestedParameter[];
  readonly context: ContextParameter | undefined;
  readonly frame: BlockFrame;
} {
  const taken = slots?.parameters ?? [];
  const implicit =
    taken.length === 1
      ? context.checker.bindings.implicitParameterOf(context.module, block)
      : undefined;
  const parameters = taken.map(({ type, passing }) => ({
    node:
      implicit?.owner.kind === 'UnwrittenParameter'
        ? implicit.owner
        : unwrittenParameter(block, undefined),
    type,
    passing,
    rest: undefined,
  }));
  return {
    parameters,
    context: lambdaContext(context, block, slots),
    frame: { implicit, arity: taken.length },
  };
}

/**
 * Which function types `block` can take while a call chooses its function: any with fixed
 * parameters, exactly one where it uses an `it` nothing else could mean.
 */
export function blockAccepts(context: BodyContext, block: BlockLambda): Admits {
  const needsOne = usesUnclaimedIt(context, block);
  return (expected, isOpen) => {
    const shape = expectedFunction(expected);
    return (
      isOpen(expected) ||
      (shape !== undefined &&
        shape.pack === undefined &&
        (!needsOne || shape.parameters.length === 1))
    );
  };
}

/**
 * What the use `name` of `it` denotes (§6.5), chosen and recorded as the body is checked: the
 * innermost block around it binding `it`, else what binding found, reporting an `it` it hides, or
 * one nothing declares.
 */
export function implicitParameterUse(context: BodyContext, name: Identifier): Entity | undefined {
  const { found, declared, nearest } = meaningOf(context, name);
  if (nearest === undefined) {
    const innermost = nearestFrame(context.functions.frames, (frame) => frame.block)?.found;
    if (declared === undefined && innermost !== undefined) {
      context.report(checkerDiagnostics.itUnbound(name.span, innermost.arity));
    }
    return found;
  }
  if ('declared' in nearest.found) {
    return nearest.found.declared;
  }
  // An enclosing block's `it` is reachable from here too, as a declared one is.
  if (declared !== undefined || nearest.outer.some((each) => each.block?.implicit !== undefined)) {
    context.report(checkerDiagnostics.itHides(name.span));
  }
  context.recordChosen(name, nearest.found.it);
  return nearest.found.it;
}

/**
 * What the use `name` of `it` would denote, asked before it is checked and leaving nothing behind:
 * what a call reads of a callee named `it` (expressions/calls/callee-reads.ts), which is a
 * variable's value where a block binds it, as checking the name then chooses.
 */
export function implicitParameterMeant(context: BodyContext, name: Identifier): Entity | undefined {
  const { found, nearest } = meaningOf(context, name);
  if (nearest === undefined) {
    return found;
  }
  return 'declared' in nearest.found ? nearest.found.declared : nearest.found.it;
}

/**
 * What binding found the use `name` of `it` to be (`found`), that where something declares it
 * (`declaredAmong`), and the nearest function around the use that decides it instead: one `it` is
 * declared in, or a block binding `it`.
 */
function meaningOf(context: BodyContext, name: Identifier) {
  const found = context.checker.bindings.entityOf(context.module, name);
  const declared = declaredAmong(found);
  const nearest = nearestFrame(context.functions.frames, (frame) => {
    if (declared !== undefined && declaresWithin(declared, frame)) {
      return { declared };
    }
    return frame.block?.implicit === undefined ? undefined : { it: frame.block.implicit };
  });
  return { found, declared, nearest };
}

/**
 * `found`, what a use of `it` was bound to, where something declares it: a called name no scope
 * defines is bound to a set argument-dependent lookup may fill (`declaresNothing`), no `it` a
 * block's could hide.
 */
function declaredAmong(found: Entity | undefined): Entity | undefined {
  return found === undefined || declaresNothing(found) ? undefined : found;
}

/**
 * Whether `entity` is the function set of a called name no scope defines (binder
 * link/unseen-functions.ts), which holds no overload; a set bound to a declared name holds one at
 * least. Here, its one reader: the cohesion rule keeps an export with its users.
 */
function declaresNothing(entity: Entity): boolean {
  return entity.kind === 'functions' && entity.overloads.length === 0;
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
  return itUses(block.body).some(
    (use) => declaredAmong(bindings.entityOf(context.module, use)) === undefined,
  );
}

/**
 * The uses of `it` under `node`, but inside the block lambdas nested in it; a member's or an
 * argument's name is no use.
 */
function itUses(node: SyntaxNode): readonly Identifier[] {
  switch (node.kind) {
    case 'Identifier':
      return namesImplicitParameter(node) ? [node] : [];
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

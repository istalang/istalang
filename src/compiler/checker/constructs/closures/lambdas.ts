/**
 * Lambdas (§6.4): each is a function value, checked inside the body holding it as a nested
 * function (nested-functions.ts).
 *
 * - A lambda's parameter has its written type, or else the expected function type's, found
 *   through the optionals a value is wrapped into where one is expected (§4.2). One with
 *   neither is reported, as nothing could give it. Its result is its written type, or else the
 *   expected function type's, so a named lambda passed where a function is expected may call
 *   itself (§4.4); with neither, it is what the body produces, as it is for a lambda whose result
 *   binds a type parameter of the call it is passed to (§8.1, `inferLambda`).
 * - An async function's written result is its `Future<T>`, as for a declared one (§6.1), and so is
 *   its function type's (§6.4): its body gives the `T` an `await` on a call yields. Where a future
 *   is expected of a lambda's call, its body gives the future's value, a plain one's made a future
 *   already resolved, or a plain one's the future itself, every producer alike (`bodyResultGiven`).
 * - A block lambda (§6.5) declares no parameters: it takes the expected function type's, and is
 *   admitted while a call chooses its function by how many it can take (blocks.ts).
 */

import {
  type BlockLambda,
  type DeclaredLambda,
  isBlockLambda,
  type Lambda,
} from '../../../syntax/expressions/closures/lambdas.ts';
import { unparenthesized } from '../../../syntax/expressions/index.ts';
import { awaits } from '../../../syntax/tokens/words/qualifiers.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import { isWithin } from '../../types/conditions/implication.ts';
import type { Admits } from '../../types/fitting/expected.ts';
import { expectedFunction } from '../../types/fitting/expected.ts';
import {
  kindSlotOf,
  sendableSend,
  writtenKindOf,
} from '../../types/type/functions/function-qualifiers.ts';
import { functionType } from '../../types/type/functions/function-types.ts';
import { plainValue } from '../../types/type/functions/passing.ts';
import type { FunctionType, Type } from '../../types/type/index.ts';
import { errorType, expectsError, neverType } from '../../types/type/primitives.ts';
import { blockTail, type Produced, producedBy } from '../agreement/agreement.ts';
import { declaredBodyResult, wholeWrittenTypeOf } from '../declarations/functions/signatures.ts';
import { blockAccepts, blockParameters } from './blocks.ts';
import { checkNested, nestedParameters, type ParameterSlots } from './nested-functions.ts';
import { givenKindOf, heldKindOf } from './nested-types.ts';

/**
 * For a lambda whose result isn't written, or with a parameter to infer, which parameter types it
 * can take, as an argument the chosen function decides (§8.1): its body then has what the call
 * expects of its result as a guide, as Kotlin's lambdas do. Undefined for one written whole,
 * parameters and result, which has a type of its own, but for an async one given no kind, whose
 * future takes the kind expected of it (proposal 8, Rule 2). A written parameter takes what fits it, a
 * plain lambda a function type giving a future too, which it fits made async, and an async lambda
 * only one giving a future (§6.4).
 */
export function lambdaAccepts(context: BodyContext, node: Lambda): Admits | undefined {
  if (isBlockLambda(node)) {
    return blockAccepts(context, node);
  }
  const { checker } = context;
  const parameters = node.parameters.filter((parameter) => parameter.kind === 'Parameter');
  const written = writtenParameterTypes(context, node);
  const writtenKind = writtenKindOf(checker.typeRules, node.qualifiers);
  const writtenWhole = node.returnType !== undefined && written.every((type) => type !== undefined);
  if (writtenWhole && (writtenKind !== undefined || !awaits(node.qualifiers))) {
    return undefined;
  }
  const fixed = parameters.filter((parameter) => !parameter.isRest).length;
  const hasRest = fixed < parameters.length;
  // A pack still open takes what written parameters are left past the fixed ones (§8.1).
  const isWritten = written.every((type) => type !== undefined) && !hasRest;
  return (expected, isOpen) => {
    const shape = expectedFunction(expected);
    const fillsPack =
      isWritten &&
      shape?.pack !== undefined &&
      isOpen(shape.pack) &&
      shape.parameters.length <= fixed;
    return (
      shape !== undefined &&
      (writtenKind === undefined ||
        isOpen(shape.mark) ||
        isWithin(writtenKind, shape.mark, checker.typeRules)) &&
      (!awaits(node.qualifiers) ||
        isOpen(shape.result) ||
        checker.fitting.awaitedOf(shape.result)?.value !== undefined) &&
      (fillsPack || takesCountOf(shape, fixed, hasRest)) &&
      parameters.every((parameter, index) => {
        const slot = shape.parameters[index];
        const type = written[index];
        return (
          (parameter.pattern === undefined || slot?.passing.kind !== 'reference') &&
          (type === undefined ||
            slot === undefined ||
            isOpen(slot.type) ||
            checker.fitOf(slot.type, type) !== undefined)
        );
      })
    );
  };
}

/**
 * For a lambda declaring its parameters, the function types whose count of parameters it can be a
 * value of, whatever their types (§6.4): a function type's count is part of its form, known while a
 * call is still finding what its parameters are, so `fn x: 1` is no `fn(U, U) -> Int`. One ending
 * in a pack, whose count is known only once a function is chosen (§8.1), and any other type, it
 * leaves to what else it takes. Undefined for a block, which takes any count (blocks.ts).
 */
export function lambdaCountAdmits(node: Lambda): Admits | undefined {
  if (isBlockLambda(node)) {
    return undefined;
  }
  const parameters = node.parameters.filter((parameter) => parameter.kind === 'Parameter');
  const fixed = parameters.filter((parameter) => !parameter.isRest).length;
  const hasRest = fixed < parameters.length;
  return (expected) => {
    const shape = expectedFunction(expected);
    return shape?.pack !== undefined || shape === undefined || takesCountOf(shape, fixed, hasRest);
  };
}

/** Whether a lambda of `fixed` parameters, and a rest if it `hasRest`, takes `shape`'s count. */
function takesCountOf(shape: FunctionType, fixed: number, hasRest: boolean): boolean {
  return shape.parameters.length === fixed && (shape.pack !== undefined) === hasRest;
}

/**
 * The function type a lambda's written parameters make it, its result `Never`, which bounds what
 * the call it is passed to gives its parameters and nothing of its result (§8.1); sendable, since
 * what it captures is known only once its body is checked against the parameter (§17.1). Undefined
 * unless every parameter, and no result, is written.
 */
export function writtenInputs(context: BodyContext, node: Lambda): Type | undefined {
  // A block writes no parameters: how many it takes is the function type's to say (§6.5).
  if (isBlockLambda(node)) {
    return undefined;
  }
  const written = writtenParameterTypes(context, node);
  const types = written.flatMap((type) => type ?? []);
  const plain = node.parameters.every(
    (parameter) => parameter.kind === 'Parameter' && !parameter.isRest,
  );
  if (node.returnType !== undefined || types.length < written.length || !plain) {
    return undefined;
  }
  return functionType({
    send: sendableSend,
    mark: kindSlotOf(context.checker.typeRules, node.qualifiers),
    parameters: types.map((type) => ({ type, passing: plainValue })),
    result: neverType,
  });
}

/** The types `node`'s parameters are written with, by parameter; undefined where one isn't. */
function writtenParameterTypes(
  context: BodyContext,
  node: DeclaredLambda,
): readonly (Type | undefined)[] {
  const { checker, module } = context;
  return node.parameters
    .filter((parameter) => parameter.kind === 'Parameter')
    .map((parameter) =>
      wholeWrittenTypeOf(checker, module, parameter, (written) => context.resolveType(written)),
    );
}

export function checkLambda(context: BodyContext, node: Lambda, expected: Type | undefined): Type {
  const checked = context.functions.checkedOf(node);
  if (checked !== undefined) {
    return checked.type;
  }
  const shape = expectedFunction(expected);
  if (shape === undefined && expectsError(expected)) {
    return checkLambdaAs(context, node, errorSlots(node), { kind: 'declared', type: errorType });
  }
  return checkLambdaAs(
    context,
    node,
    shape,
    shape === undefined ? undefined : { kind: 'declared', type: shape.result },
  );
}

/**
 * A lambda expected of the error type, its cause reported: every parameter is of the error type,
 * a block's one, so its `it` is that parameter, and so is its result, so what only its result
 * would have bounded in its body, a call's type arguments, settles to it, reporting nothing more.
 */
function errorSlots(node: Lambda): ParameterSlots {
  const slot = { type: errorType, passing: plainValue };
  if (isBlockLambda(node)) {
    return { parameters: [slot], pack: undefined };
  }
  return { parameters: node.parameters.map(() => slot), pack: errorType };
}

/**
 * A lambda passed where its parameters' types are known and its result is its body's to decide,
 * since it bounds type parameters of the call (§8.1); `guide`, what the call expects of the
 * result, guides the body without declaring the result, open in the call's constraint scope where
 * the call doesn't know it yet, so a body that joins the scope is advised by it.
 */
export function inferLambda(
  context: BodyContext,
  node: Lambda,
  slots: ParameterSlots,
  guide?: Type,
): Type {
  return checkLambdaAs(
    context,
    node,
    slots,
    guide === undefined ? undefined : { kind: 'guided', type: guide },
  );
}

/**
 * What a lambda's position says of its result: the type it is declared to give, or how it guides
 * its body only, the result being what the body gives.
 */
interface ResultGiven {
  readonly kind: 'declared' | 'guided';
  readonly type: Type;
}

/** What a lambda's body is said to give: as `ResultGiven`, or, declared, a future of it instead. */
interface BodyResultGiven extends ResultGiven {
  readonly orFuture?: Type | undefined;
}

/**
 * What a lambda's position says of what its body gives, where it says `result` of its call
 * (§6.4): the value of the future expected, which an async lambda's body gives, and a plain
 * one's too, made a future already resolved, or else that future itself, as a plain lambda
 * forwarding a call gives it; nothing where no future is expected of an async one, nor where a
 * plain one's result is still being inferred.
 */
function bodyResultGiven(
  context: BodyContext,
  node: Lambda,
  result: ResultGiven | undefined,
): BodyResultGiven | undefined {
  if (result === undefined) {
    return undefined;
  }
  const isPlain = !awaits(node.qualifiers);
  const value = context.checker.fitting.awaitedOf(result.type)?.value;
  if (value === undefined) {
    return isPlain ? result : undefined;
  }
  if (isPlain && result.kind === 'guided') {
    // Its body gives the value, or forwards a future of it: only what it gives says which, and the
    // value guessed would bound the call's result by a forwarded future.
    return undefined;
  }
  const orFuture = isPlain ? result.type : undefined;
  return { ...result, type: value, orFuture };
}

/** A lambda where its position gives `slots` for its parameters and says `result`, when it does. */
function checkLambdaAs(
  context: BodyContext,
  node: Lambda,
  slots: ParameterSlots | undefined,
  result: ResultGiven | undefined,
): Type {
  const ofBody = bodyResultGiven(context, node, result);
  const given = ofBody?.kind === 'declared' ? ofBody.type : undefined;
  const hint = ofBody?.kind === 'guided' ? ofBody.type : undefined;
  const declaredResult =
    node.returnType === undefined
      ? given
      : declaredBodyResult(context.checker, node, (written) => context.resolveType(written));
  const { parameters, block } = isBlockLambda(node)
    ? blockOf(context, node, slots)
    : { parameters: nestedParameters(context, node.parameters, slots), block: undefined };
  return checkNested(context, node, {
    name: node.name,
    parameters,
    declaredResult,
    orFuture: node.returnType === undefined ? ofBody?.orFuture : undefined,
    guide: hint,
    reach: node.span,
    givenKind:
      givenKindOf(context, node.qualifiers, slots?.mark) ?? heldKindOf(context.checker, parameters),
    tail: (declared) => lambdaTail(context, node, declared ?? hint),
    block,
  });
}

/** A block lambda's parameters, and what its position made of it (blocks.ts). */
function blockOf(context: BodyContext, node: BlockLambda, slots: ParameterSlots | undefined) {
  const { parameters, frame } = blockParameters(context, node, slots);
  return { parameters, block: frame };
}

/** What `node`'s body produces, checked expecting `expected`. */
function lambdaTail(context: BodyContext, node: Lambda, expected: Type | undefined): Produced {
  if (isBlockLambda(node)) {
    return blockTail(context, node.body, context.block(node.body, expected));
  }
  // A literal it gives while its result is open stays fresh, as a block's value does.
  const type = context.part(node.body, expected);
  // A body of several statements is a block expression, whose tail produces as a `fn`'s does.
  const body = unparenthesized(node.body);
  return body.kind === 'BlockExpression'
    ? blockTail(context, body.block, type)
    : producedBy(context, node.body, type);
}

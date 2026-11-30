/**
 * Nested functions, lambdas and local `fn`s alike (§6.4): each is checked inside the body holding
 * it, in a FunctionScope of its own (functions.ts).
 *
 * - A local `fn` is a `const` bound to a lambda: its parameters are typed as a declared function's
 *   are, and its result is written or inferred. Being one value, neither a lambda nor a local `fn`
 *   can be generic or have default values or an array's rest parameter, which stand for overloads
 *   (§6.1). Its rest may be a pack of the function around it (§8.1), which each instantiation
 *   flattens into single parameters, so its type ends in that pack.
 * - The function's own name, a local `fn`'s or a named lambda's, is declared before the body is
 *   checked when the result is known, so the body may call it; otherwise calling it is recursion
 *   needing a declared result (functions.ts).
 * - Its `Send` is the least its captures allow (types/traits/derived/sendability.ts): sendable when
 *   every capture is a copy of a sendable value, inert when every one reaches no disposable. A
 *   captured `let` counts as its cell (§6.4), so a function capturing one is inert at best (§17.1).
 *   Inside its own body, its name has the plain type, since what it captures is known only once the
 *   body is checked.
 * - The type is recorded with the parameters and captures for lowering (`functionOf`).
 */

import {
  type FunctionDeclaration,
  nestedFunctionSpan,
} from '../../../syntax/declarations/functions.ts';
import type { Parameter } from '../../../syntax/expressions/closures/parameters.ts';
import {
  parameterSite,
  writtenByReference,
} from '../../../syntax/expressions/closures/parameters.ts';
import { patternHead, unparenthesizedPattern } from '../../../syntax/patterns/readings.ts';
import { awaits } from '../../../syntax/tokens/words/qualifiers.ts';
import { cutShort, type Identifier, type Invalid } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import type { NestedParameter } from '../../check.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { BlockFrame } from '../../contexts/body/function-frames.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { checkNamedMark } from '../../rules/kinds/signature-kinds.ts';
import type { NestedFunction } from '../../surface/body/checked-function.ts';
import { kindOfFunction } from '../../types/marks/function-kinds.ts';
import { isOneKind } from '../../types/marks/marks.ts';
import { plainSend } from '../../types/type/functions/function-qualifiers.ts';
import { isPack, packRestSlot, type RestSlot } from '../../types/type/functions/function-types.ts';
import type { FunctionType, Type } from '../../types/type/index.ts';
import { errorType, unitType } from '../../types/type/primitives.ts';
import { blockTail, type Produced } from '../agreement/agreement.ts';
import {
  checkPatternParameter,
  declaredBodyResult,
  wholeWrittenTypeOf,
  writtenTypeOf,
} from '../declarations/functions/signatures.ts';
import { declareParameter } from '../patterns/targets.ts';
import { FunctionScope } from './function-scope.ts';
import { nestedTypeOf, recordedNested } from './nested-types.ts';
import { declareOwnCall } from './own-calls.ts';
import { ReturnScope } from './returns.ts';

/** A local `fn`: its name, a `const` holding the function, from here on (§6.4). */
export function checkLocalFunction(context: BodyContext, node: FunctionDeclaration): Type {
  const body = context.checker.inputs.bodyOf(context.module, node);
  if (node.typeParameters.length > 0) {
    context.report(checkerDiagnostics.nestedFunctionForm(node.name.span, 'type parameters'));
  }
  checkNamedMark(context.checker, context.module, node);
  if (body !== undefined) {
    checkNested(context, node, {
      name: node.name,
      parameters: nestedParameters(context, node.parameters, undefined),
      declaredResult: declaredBodyResult(context.checker, node, (written) =>
        context.resolveType(written),
      ),
      reach: nestedFunctionSpan(node, body),
      // A local `fn`'s mark is its head's, as a declared function's is (Rule 2).
      givenKind: kindOfFunction(context.checker, node),
      tail: (declared) => blockTail(context, body, context.block(body, declared)),
    });
  }
  return unitType;
}

export function checkNested(
  context: BodyContext,
  node: NestedFunction,
  header: NestedHeader,
): Type {
  const { name, parameters, declaredResult } = header;
  const codeKind = header.givenKind ?? context.codeKind;
  // An async one waits in its kind, which its future needs one of (§9.1).
  if (awaits(node.qualifiers) && !isOneKind(context.checker, codeKind)) {
    context.report(checkerDiagnostics.unkindedFuture(node.span));
  }
  if (name !== undefined && declaredResult !== undefined) {
    context.variables.declare(
      name,
      nestedTypeOf(context, node, parameters)(declaredResult, plainSend, codeKind),
    );
  }
  const scope = new FunctionScope(node, {
    isAsync: awaits(node.qualifiers),
    codeKind,
    returns: new ReturnScope(
      declaredResult,
      header.block === undefined ? 'function' : 'block',
      header.guide,
      header.orFuture,
    ),
    reach: header.reach,
    block: header.block,
  });
  // Its body reads what holds where it is written, of what nothing changes before it runs.
  const { narrowing } = context;
  const result = narrowing.within(narrowing.capturedBy(node), () =>
    context.functions.inside(scope, () => {
      for (const parameter of parameters) {
        declareParameter(context, parameter);
      }
      declareOwnCall(context);
      return scope.returns.result(context, () => header.tail(declaredResult));
    }),
  );
  // What the scope it stands in judges later inside it may capture more, and what its body gave
  // and its parameters' types settle with the scope (wiring/body/scopes/constraint-scope.ts): it is
  // recorded again then.
  const finished = (produces: Type, solved?: (type: Type) => Type): FunctionType =>
    recordedNested(context, { ...header, node, scope }, produces, solved);
  const type = finished(result);
  if (context.scopes.isOpen) {
    context.scopes.whenSolved((solved) => {
      finished(solved(result), solved);
    });
  }
  return type;
}

/**
 * A nested function's parameters: each written type, its annotation or the type its pattern names
 * whole, or else the slot of the expected function type at its position, a reference if the slot
 * takes one, and for a rest parameter the expected type's pack; a generic type its pattern names
 * bare takes its type arguments from that slot, and is resolved as written only where there is
 * none, which reports them missing. Default values, and a rest parameter that isn't a pack, are
 * refused (§6.4).
 */
export function nestedParameters(
  context: BodyContext,
  nodes: readonly (Parameter | Invalid)[],
  slots: ParameterSlots | undefined,
): readonly NestedParameter[] {
  return nodes.flatMap((node, index) => {
    if (node.kind === 'Invalid') {
      return [];
    }
    const site = parameterSite(node);
    if (node.defaultValue !== undefined) {
      context.report(checkerDiagnostics.nestedFunctionForm(site.span, 'default values'));
    }
    const { checker, module } = context;
    const parameter =
      typedAs(context, node, wholeWrittenTypeOf(checker, module, node)) ??
      expectedSlot(node, index, slots) ??
      typedAs(context, node, writtenTypeOf(checker, module, node));
    checkPatternParameter(context, node, parameter?.reference === true);
    if (node.isRest && parameter !== undefined && !fillsRest(parameter.type)) {
      const form = "an array's rest parameter";
      context.report(checkerDiagnostics.nestedFunctionForm(site.span, form));
    }
    if (parameter === undefined) {
      if (!patternCutShort(node)) {
        const count = slots?.parameters.length;
        context.report(checkerDiagnostics.parameterTypeUnknown(site.span, node.name?.text, count));
      }
      return [{ node, type: errorType, reference: false, rest: restOf(node) }];
    }
    return [{ node, ...parameter, rest: restOf(node) }];
  });
}

/** Whether `node`'s pattern names its type through a name cut short, which the parser reported. */
function patternCutShort(node: Parameter): boolean {
  const head =
    node.pattern === undefined ? undefined : patternHead(unparenthesizedPattern(node.pattern));
  return head !== undefined && cutShort(head.path);
}

/** What checking a nested function needs beyond its node. */
interface NestedHeader {
  readonly name: Identifier | undefined;
  readonly parameters: readonly NestedParameter[];
  /** What its body is declared to give, its call giving a future of it where it is async. */
  readonly declaredResult: Type | undefined;
  /** A future of `declaredResult`, which a plain lambda's body may give instead (§6.4). */
  readonly orFuture?: Type | undefined;
  /**
   * For a lambda whose result a call is still inferring, what guides its `return`s (returns.ts).
   */
  readonly guide?: Type | undefined;
  /** What the function's text covers, header and body. */
  readonly reach: AnchoredSpan;
  /** The kind its head or position gives it (proposal 8, Rule 2); undefined where neither does. */
  readonly givenKind: Type | undefined;
  /** Checks the body, expecting `declared` of it; its tail. */
  readonly tail: (declared: Type | undefined) => Produced;
  /** For a block lambda, what its position made of it (§6.5); none for any other function. */
  readonly block?: BlockFrame | undefined;
}

/** What a nested function's parameter collects into: a rest parameter, a pack's tuple (§6.4). */
function restOf(node: Parameter): RestSlot | undefined {
  return node.isRest ? packRestSlot : undefined;
}

/** Whether a nested function's rest may be of type `type`: a pack, or a mistake reported. */
function fillsRest(type: Type): boolean {
  return isPack(type) || type.kind === 'error';
}

/** What the expected function type gives the parameter `node` at `index`: its slot, or its pack. */
function expectedSlot(
  node: Parameter,
  index: number,
  slots: ParameterSlots | undefined,
): FunctionType['parameters'][number] | undefined {
  if (!node.isRest) {
    return slots?.parameters[index];
  }
  return slots?.pack === undefined ? undefined : { type: slots.pack, reference: false };
}

/**
 * `node` typed as `written` says, a reference if it writes one; undefined where none is written.
 */
function typedAs(
  context: BodyContext,
  node: Parameter,
  written: TypeNode | undefined,
): { readonly type: Type; readonly reference: boolean } | undefined {
  return written === undefined
    ? undefined
    : { type: context.resolveType(written), reference: writtenByReference(node) };
}

/**
 * What an expected function type gives a lambda: its parameters' slots, any pack, and the kind its
 * calls run in, where it says.
 */
export type ParameterSlots = Pick<FunctionType, 'parameters' | 'pack'> &
  Partial<Pick<FunctionType, 'mark'>>;

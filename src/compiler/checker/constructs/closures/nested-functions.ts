/**
 * Nested functions, lambdas and local `fn`s alike (§6.4): each is checked inside the body holding
 * it, in a FunctionScope of its own (functions.ts).
 *
 * - A local `fn` is a `const` bound to a lambda: its parameters are typed as a declared function's
 *   are, and its result is written or inferred. Being one value, neither a lambda nor a local `fn`
 *   can be generic or have default values or an array's rest parameter, which stand for overloads
 *   (§6.1). Its rest may be a pack of the function around it (§8.1), which each instantiation
 *   flattens into single parameters, so its type ends in that pack. Its context is its own, as a
 *   declared function's is (constructs/declarations/functions/contexts/contexts.ts), while a lambda
 *   takes its position's and reads the rest from around it.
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

import { contextEntity } from '../../../binder/entities/implicit-parameters.ts';
import {
  type FunctionDeclaration,
  nestedFunctionSpan,
} from '../../../syntax/declarations/functions.ts';
import type { Lambda } from '../../../syntax/expressions/closures/lambdas.ts';
import type { Parameter } from '../../../syntax/expressions/closures/parameters.ts';
import { parameterSite } from '../../../syntax/expressions/closures/parameters.ts';
import { awaits } from '../../../syntax/tokens/words/qualifiers.ts';
import type { Identifier, Invalid } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import type { NestedParameter } from '../../check.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { BlockFrame, ProvidedContext } from '../../contexts/body/function-frames.ts';
import { readingOf } from '../../contexts/body/pass-records.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { checkNamedMark } from '../../rules/kinds/signature-kinds.ts';
import type { NestedFunction } from '../../surface/body/checked-function.ts';
import type { ContextParameter } from '../../surface/declared/parameters.ts';
import { codeParameters, contextParameter } from '../../surface/declared/parameters.ts';
import { markOfFunction } from '../../types/marks/function-marks.ts';
import { isOneKind } from '../../types/marks/marks.ts';
import { sendType } from '../../types/type/functions/function-qualifiers.ts';
import { isPack, packRestSlot, type RestSlot } from '../../types/type/functions/function-types.ts';
import { plainValue } from '../../types/type/functions/passing.ts';
import type { FunctionType, ParameterSlot, Type } from '../../types/type/index.ts';
import { errorType, unitType } from '../../types/type/primitives.ts';
import { misplacedWords } from '../../types/written/written-words.ts';
import { blockTail, type Produced } from '../agreement/agreement.ts';
import {
  checkPatternParameter,
  declaredBodyResult,
  wholeWrittenTypeOf,
  writtenPassing,
  writtenTypeOf,
} from '../declarations/functions/signatures.ts';
import { declareParameter } from '../patterns/targets.ts';
import { FunctionScope } from './function-scope.ts';
import { nestedTypeOf, recordedNested } from './nested-types.ts';
import {
  clauseParameterOf,
  ownContextParameter,
  ownProvided,
  providedBy,
} from './provided-contexts.ts';
import { ReturnScope } from './returns.ts';

/** A local `fn`: its name, a `const` holding the function, from here on (§6.4). */
export function checkLocalFunction(context: BodyContext, node: FunctionDeclaration): Type {
  const { checker, module } = context;
  const body = checker.inputs.bodyOf(module, node);
  if (node.typeParameters.length > 0) {
    context.report(checkerDiagnostics.nestedFunctionForm(node.name.span, 'type parameters'));
  }
  checkNamedMark(context.checker, context.module, node);
  const reading = readingOf(context.provisional);
  if (body !== undefined) {
    checkNested(context, node, {
      name: node.name,
      parameters: nestedParameters(context, node.parameters, undefined),
      context: ownContextParameter(checker, module, node, reading),
      provides: ownProvided(checker, module, node, reading),
      declaredResult: declaredBodyResult(context.checker, node, (written) =>
        context.resolveType(written),
      ),
      reach: nestedFunctionSpan(node, body),
      // A local `fn`'s mark is its head's, as a declared function's is (Rule 2).
      givenMark: markOfFunction(context.checker, node),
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
  const codeMark = header.givenMark ?? context.codeMark;
  // An async one waits in its kind, which its future needs one of (§9.1).
  if (awaits(node.qualifiers) && !isOneKind(context.checker, codeMark)) {
    context.report(checkerDiagnostics.unkindedFuture(node.span, 'nested'));
  }
  if (name !== undefined && declaredResult !== undefined) {
    context.variables.declare(
      name,
      nestedTypeOf(
        context,
        node,
        parameters,
        header.context,
      )(declaredResult, sendType(context.checker.typeRules, 'plain'), codeMark),
    );
  }
  const scope = new FunctionScope(node, {
    isAsync: awaits(node.qualifiers),
    codeMark,
    returns: new ReturnScope(
      declaredResult,
      header.block === undefined ? 'function' : 'block',
      header.guide,
      header.orFuture,
    ),
    reach: header.reach,
    block: header.block,
    provides: header.provides ?? providedBy(context.module, header.context),
  });
  // Its body reads what holds where it is written, of what nothing changes before it runs.
  const { narrowing } = context;
  const result = narrowing.within(narrowing.capturedBy(node), () =>
    context.functions.inside(scope, () => {
      for (const parameter of codeParameters(parameters, header.context)) {
        declareParameter(context, parameter);
      }
      return scope.returns.result(context, () => header.tail(declaredResult));
    }),
  );
  // What the scope it stands in judges later inside it may capture more, and what its body gave and
  // its parameters' types settle with the scope (wiring/body/scopes/constraint-scope/index.ts): it
  // is recorded again then.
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
    const resolve = (written: TypeNode) => context.resolveType(written);
    const expected = expectedSlot(node, index, slots);
    const parameter =
      typedAs(node, wholeWrittenTypeOf(checker, module, node, resolve), expected) ??
      withWrittenWords(node, expected) ??
      typedAs(node, writtenTypeOf(checker, module, node, resolve), expected);
    checkPatternParameter(context, node, parameter?.passing ?? plainValue);
    if (node.isRest && parameter !== undefined && !fillsRest(parameter.type)) {
      const form = "an array's rest parameter";
      context.report(checkerDiagnostics.nestedFunctionForm(site.span, form));
    }
    if (parameter === undefined) {
      const count = slots?.parameters.length;
      context.report(checkerDiagnostics.parameterTypeUnknown(site.span, node.name?.text, count));
      return [{ node, type: errorType, passing: plainValue, rest: restOf(node) }];
    }
    for (const misplaced of misplacedWords(node.words, parameter.type)) {
      context.report(misplaced);
    }
    return [{ node, ...parameter, rest: restOf(node) }];
  });
}

/** What checking a nested function needs beyond its node. */
interface NestedHeader {
  readonly name: Identifier | undefined;
  readonly parameters: readonly NestedParameter[];
  /** Its `__context`, where its clause or its position gives it one (§6.1). */
  readonly context: ContextParameter | undefined;
  /** What its context provides the calls in it, where not `context` as known (§6.1). */
  readonly provides?: ProvidedContext | undefined;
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
  readonly givenMark: Type | undefined;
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
): ParameterSlot | undefined {
  if (!node.isRest) {
    return slots?.parameters[index];
  }
  return slots?.pack === undefined ? undefined : { type: slots.pack, passing: plainValue };
}

/** The expected slot `expected`, passed as `node` takes it (`writtenPassing`). */
function withWrittenWords(
  node: Parameter,
  expected: ParameterSlot | undefined,
): ParameterSlot | undefined {
  return expected === undefined
    ? undefined
    : { type: expected.type, passing: writtenPassing(node, expected.passing) };
}

/**
 * `node` of the type it is written with, a reference if it writes one, else by value with its words
 * or the expected slot's; undefined for none.
 */
function typedAs(
  node: Parameter,
  written: Type | undefined,
  expected: ParameterSlot | undefined,
): ParameterSlot | undefined {
  return written === undefined
    ? undefined
    : { type: written, passing: writtenPassing(node, expected?.passing) };
}

/**
 * What an expected function type gives a lambda: its parameters' slots, any pack, and the kind its
 * calls run in, where it says.
 */
export type ParameterSlots = Pick<FunctionType, 'parameters' | 'pack'> &
  Partial<Pick<FunctionType, 'mark' | 'context'>>;

/**
 * A lambda's `__context` (§6.1, §6.4): the one its `using` clause writes, else the one of the
 * function type it is expected as, held alike by its `contextEntity`, which provides its fields to
 * the calls in it, a block's alike (§6.5); none where neither gives one, so its calls take theirs
 * from what encloses it.
 */
export function lambdaContext(
  context: BodyContext,
  lambda: Lambda,
  slots: ParameterSlots | undefined,
): ContextParameter | undefined {
  const written = clauseParameterOf(context.checker, context.module, lambda);
  const taking = slots?.context;
  if (written !== undefined || taking === undefined) {
    return written;
  }
  const holder = contextEntity(context.module, lambda).owner;
  return contextParameter(holder, taking);
}

/**
 * The data rule (proposal 8, Rule 2) over a checked body: code handles only data its mark allows,
 * so every value its body and its defaults handle is of no kind or of the function's own. It runs
 * once the body is checked, walking the body's nodes to find which function computes each, and
 * reading what the checked body records of each node:
 *
 * - the value an expression computes, where it is computed: one of a kind put into an `any` value,
 *   whose type hides it, is judged there, so such a value is made only in code of its kind, and no
 *   call or crossing takes it to the other's (§8.2);
 * - the type a value is fitted to where it is used, a union it is put into among them, and the
 *   type of each name a declaration, a pattern or a loop binds;
 * - the types each call it makes instantiates, written or implicit, its witnesses' included: its
 *   type arguments, and a requirement's `Self` and trait arguments; a generic callee handles its
 *   type parameters' values as simple data (Rule 3), so the code instantiating it handles them;
 * - for a lambda or a local `fn`, its signature and what it captures, judged by its own mark, and
 *   its body, a local `fn`'s held apart from the tree's nodes;
 * - for a field loop, each pass its body was checked in (§11.2).
 *
 * It reads a body once it is checked, as solved; what a nested function infers its mark from while
 * it is, it reads at the same sites (resolution/applying/call-kinds.ts `handledBy`).
 *
 * The walk takes a node's children where they run, a sugar's being the core it was checked as
 * (`childrenRunning`), so a trailing lambda's call is judged inside the lambda, by its mark (§6.5).
 * One value per function is reported, the first its text holds, its signature's (signature-kinds.ts
 * `signatureRefusal`) and its defaults' before its body's: the mark it asks for mends them all, or
 * none does.
 *
 * A type's kinds are read off its fields' written types (properties/value-kinds.ts), so a field
 * whose type its default gives holds no part whose kind the type arguments decide (§6.1).
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import { typeParametersOf } from '../../../syntax/declarations/binders.ts';
import {
  declaredFunctionName,
  isFieldsFunction,
} from '../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { ContextConstantDeclaration } from '../../../syntax/declarations/index.ts';
import type { DeclaredStruct } from '../../../syntax/declarations/structs.ts';
import type { EnumDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import { defaultValuesOf } from '../../../syntax/expressions/closures/parameters.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { VariableDeclaration } from '../../../syntax/statements/index.ts';
import { isOverFields } from '../../../syntax/statements/readings.ts';
import { awaits } from '../../../syntax/tokens/words/qualifiers.ts';
import type { SyntaxNode } from '../../../syntax/tree/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { fieldChildrenOf, nestsFunction } from '../../../syntax/tree/traversal.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { functionName, hasHead } from '../../resolution/applying/call-kinds.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import type { ValueSite } from '../../surface/body/checked-fit.ts';
import type { NestedFunction } from '../../surface/body/checked-function.ts';
import { childrenRunning } from '../../surface/body/sugars.ts';
import { callsMadeWith, instantiatingTypesOf } from '../../surface/calls/call-walks.ts';
import type { ResolvedCall } from '../../surface/calls/resolved-call.ts';
import { kindOfFunction } from '../../types/marks/function-kinds.ts';
import { holdsBothKinds } from '../../types/marks/marks.ts';
import { partsDecidedBy } from '../../types/properties/value-kinds.ts';
import { typeText } from '../../types/text/type-text.ts';
import { mayBeOfKind } from '../../types/traits/derived/data-kind.ts';
import { isComputed } from '../../types/type/computed-types.ts';
import { isSimpleKind, kindType, simpleKind } from '../../types/type/functions/code-kinds.ts';
import { isNominalEntity, nominalType, parameterType, type Type } from '../../types/type/index.ts';
import { type Holding, heldKindRefusal, signatureRefusal } from './signature-kinds.ts';

/**
 * Code whose values are being judged, whether one was refused already, and the types judged so far,
 * each of which its code may hold again: one function's values share few types.
 */
interface Handler extends Omit<Holding, 'held'> {
  reported: boolean;
  readonly judged: Set<Type>;
}

/** What judging one checked body needs: the checker, where it reports, and the body's records. */
interface Judging {
  readonly checker: CheckerContext;
  readonly module: ModuleId;
  readonly body: CheckedBody;
  /** The calls the body makes, by the node making each. */
  readonly calls: ReadonlyMap<object, readonly ResolvedCall[]>;
}

/** What mends a value of a kind in a struct's defaults, which no mark can be written on. */
const fieldsRemedy =
  '; write the type of the field whose default makes it, which gives the type its kind';

/**
 * Reports, per function in `declaration`'s signature, defaults and body, the first value its mark
 * refuses; a fields function's signature, its struct's fields, gives the struct its kind
 * (properties/value-kinds.ts), so it is no value refused.
 */
export function checkDataKinds(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
): void {
  const handler: Handler = {
    own: kindOfFunction(checker, declaration),
    holder: `'${declaredFunctionName(declaration)}'`,
    remedy: isFieldsFunction(declaration) ? fieldsRemedy : undefined,
    reported: false,
    judged: new Set(),
  };
  if (!isFieldsFunction(declaration)) {
    const refusal = signatureRefusal(checker, module, declaration, handler.own);
    refuse({ checker, module }, handler, refusal);
  }
  const defaults = checker.defaultsOf(declaration);
  if (defaults !== undefined) {
    const judging = judgingOf(checker, module, defaults);
    for (const value of defaultValuesOf(declaration.parameters)) {
      judge(judging, value, handler);
    }
  }
  const body = checker.bodyOf(declaration);
  const block = checker.inputs.bodyOf(module, declaration);
  if (body !== undefined && block !== undefined) {
    judge(judgingOf(checker, module, body), block, handler);
  }
  if (isFieldsFunction(declaration)) {
    checkDefaultTypedFields(checker, module, declaration);
  }
}

/**
 * Reports each field `fields`, a fields function, reads whose type its default gives and holds a
 * part whose kind the type arguments decide: a type parameter that may be of a kind, or a type
 * they compute. A type's kinds are read off its written fields' types alone
 * (properties/value-kinds.ts), so such a field writes its type (§9.1).
 */
function checkDefaultTypedFields(
  checker: CheckerContext,
  module: ModuleId,
  fields: FunctionDeclaration,
): void {
  const parameters = typeParametersOf(fields.typeParameters);
  // A type of a kind of its own is judged where its default makes it; only one whose arguments
  // give it its kind, `Hook<T>` disposed of by live code at `Hook<Int>`, is of none yet.
  const decidesKind = (part: Type) => {
    if (part.kind === 'parameter') {
      return mayBeOfKind(checker, part);
    }
    return isComputed(part) || isSimpleKind(checker.valueKindsOf(part));
  };
  for (const { node, type } of checker.parametersOf(fields)) {
    const { name } = node;
    const decided =
      node.type === undefined && name !== undefined
        ? partsDecidedBy(checker, type, parameters).find(decidesKind)
        : undefined;
    if (name !== undefined && decided !== undefined) {
      const diagnostic = checkerDiagnostics.defaultTypedFieldKind;
      checker.report(module, diagnostic(name.span, name.text, typeText(decided)));
    }
  }
}

/**
 * Reports the first value of a kind a top-level constant's initializer handles: a `const`'s is
 * simple code, a context constant's ista code (§7.1).
 */
export function checkConstantKinds(
  checker: CheckerContext,
  module: ModuleId,
  declaration: VariableDeclaration | ContextConstantDeclaration,
): void {
  const isContext = declaration.kind === 'ContextConstantDeclaration';
  const body = isContext
    ? checker.contextConstants.bodyOf(declaration)
    : checker.constantBodyOf(declaration);
  const own = isContext ? kindType(checker.typeRules, 'ista') : simpleKind;
  const holder = isContext ? `'${declaration.name.text}'` : 'a constant';
  if (body !== undefined) {
    judge(judgingOf(checker, module, body), declaration.initializer, {
      own,
      holder,
      remedy: '',
      reported: false,
      judged: new Set(),
    });
  }
  if (isContext && declaration.type !== undefined) {
    const type = checker.contextConstants.typeOf(declaration);
    const held = [{ at: declaration.type.span, type }];
    const refusal = heldKindRefusal(checker, { own, holder, held });
    if (refusal !== undefined) {
      checker.report(module, refusal);
    }
  }
}

/**
 * Reports a struct or an enum whose values hold both kinds, which no code may handle, where it is
 * declared, its type parameters passing through as anywhere (Rule 3).
 */
export function checkDeclaredKinds(
  checker: CheckerContext,
  module: ModuleId,
  declaration: DeclaredStruct | EnumDeclaration,
): void {
  const entity = checker.bindings.entityOf(module, declaration.name);
  // A declaration the parser found no name for binds no type.
  if (entity?.kind !== 'type' || !isNominalEntity(entity)) {
    return;
  }
  const parameters = typeParametersOf(declaration.typeParameters);
  const own = nominalType(entity, parameters.map(parameterType));
  if (holdsBothKinds(checker.valueKindsOf(own))) {
    checker.report(module, checkerDiagnostics.holdsBothKinds(declaration.name.span, typeText(own)));
  }
}

function judgingOf(checker: CheckerContext, module: ModuleId, body: CheckedBody): Judging {
  const calls = new Map<object, ResolvedCall[]>();
  for (const { site, call } of body.madeCalls()) {
    calls.set(site, [...(calls.get(site) ?? []), call]);
  }
  return { checker, module, body, calls };
}

function judge(judging: Judging, node: SyntaxNode, handler: Handler): void {
  judgeNode(judging, node, handler);
  const nested = nestedOf(judging, node);
  const inner = nested ?? handler;
  if (nested !== undefined) {
    judgeNested(judging, node as NestedFunction, nested);
  }
  // A nested function's own nodes are judged by its handler; any other node's, where they run.
  const children = nestsFunction(node)
    ? fieldChildrenOf(node)
    : childrenRunning(node, judging.body.coreOf);
  for (const child of children) {
    judge(judging, child, inner);
  }
  if (isOverFields(node)) {
    for (const pass of judging.body.passesOf(node.header)) {
      const inPass = judgingOf(judging.checker, judging.module, pass.body);
      for (const child of children) {
        judge(inPass, child, inner);
      }
    }
  }
}

/** Judges what `judging`'s body records of `node`: its value, a name's type, a call's arguments. */
function judgeNode(judging: Judging, node: SyntaxNode, handler: Handler): void {
  const { body } = judging;
  const found = body.typeOf(node as Expression);
  const expected = body.expectedOf(node as ValueSite);
  const calls = judging.calls.get(node);
  const declared = node.kind === 'Identifier' ? body.declaredTypeOf(node) : undefined;
  // A value fitted where it is used is a value of the type it fits, a union it is put into, a
  // tuple's converted parts or what `Never` stands for (`none` for a `Socket?`); only one of a kind
  // can be refused, so only then is the fit tried.
  const fitted =
    found !== undefined &&
    expected !== undefined &&
    expected !== found &&
    !isSimpleKind(judging.checker.valueKindsOf(expected)) &&
    judging.checker.fitOf(found, expected) !== undefined
      ? expected
      : undefined;
  judgeValues(judging, handler, node.span, [found, fitted, declared]);
  for (const call of calls ?? []) {
    for (const each of callsMadeWith(call)) {
      judgeValues(judging, handler, node.span, instantiatingTypesOf(each));
    }
  }
}

/** Reports the first of `types`, held at `at`, that `handler`'s mark refuses, unless one was. */
function judgeValues(
  judging: Judging,
  handler: Handler,
  at: AnchoredSpan,
  types: readonly (Type | undefined)[],
): void {
  for (const type of types) {
    if (!handler.reported && type !== undefined && !handler.judged.has(type)) {
      handler.judged.add(type);
      judgeValue(judging, handler, at, type);
    }
  }
}

/** Reports `type`, held at `at`, where `handler`'s mark refuses it. */
function judgeValue(judging: Judging, handler: Handler, at: AnchoredSpan, type: Type): void {
  // Most values are of no kind, which nothing refuses.
  if (isSimpleKind(judging.checker.valueKindsOf(type))) {
    return;
  }
  refuse(judging, handler, heldKindRefusal(judging.checker, { ...handler, held: [{ at, type }] }));
}

/** Reports `refusal`, if any, as `handler`'s one. */
function refuse(
  { checker, module }: Pick<Judging, 'checker' | 'module'>,
  handler: Handler,
  refusal: Diagnostic<AnchoredSpan> | undefined,
): void {
  if (refusal !== undefined) {
    checker.report(module, refusal);
    handler.reported = true;
  }
}

/** The handler of the values `node` computes, where it is a nested function checked in the body. */
function nestedOf(judging: Judging, node: SyntaxNode): Handler | undefined {
  if (!nestsFunction(node)) {
    return undefined;
  }
  const checked = judging.body.functionOf(node);
  return checked === undefined
    ? undefined
    : {
        own: checked.type.mark,
        holder: functionName(node),
        // A function built for a sugar has no head to declare a mark on.
        remedy: hasHead(node) ? undefined : '',
        reported: false,
        judged: new Set(),
      };
}

/**
 * Judges a nested function by its own mark: its signature, what it captures, and a local `fn`'s
 * body, which the tree holds apart from its node. An async head's written `Future<…>` is what its
 * call gives, read as written (signature-kinds.ts).
 */
function judgeNested(judging: Judging, node: NestedFunction, handler: Handler): void {
  const checked = judging.body.functionOf(node);
  if (checked === undefined) {
    return;
  }
  const { checker, module } = judging;
  const written =
    awaits(node.qualifiers) && node.returnType !== undefined
      ? [
          judging.body.writtenTypeOf(node.returnType) ??
            checker.resolveType(module, node.returnType),
        ]
      : [];
  judgeValues(judging, handler, node.span, [
    ...checked.type.parameters.map((slot) => slot.type),
    checked.type.result,
    ...written,
    ...checked.captures.map((capture) => capture.type),
  ]);
  const block =
    node.kind === 'FunctionDeclaration' ? checker.inputs.bodyOf(module, node) : undefined;
  if (block !== undefined) {
    judge(judging, block, handler);
  }
}

/**
 * What a function declaration promises before its body is checked: its parameters and declared
 * result (§6.1).
 *
 * - A declared function's parameter carries its type: its annotation, or the type its pattern
 *   names (`Point{x, y}`), never both, since one type would be written twice; else its default
 *   gives one, and a parameter with none of these is reported. A pattern naming it by a name cut
 *   short (`Point.{x}`), which the parser reported, names the error type. `&T` takes a reference
 *   (§7.3), which a pattern can't take apart and a default can't give, since it passes a place.
 * - An async function declares its real result, `Future<T>`; its body produces the `T` (§6.1).
 * - A parameter's default (§6.1) is checked as part of one body per function, in which each default
 *   sees the parameters before it (`DefaultValues`). A parameter with a default may omit its type,
 *   which is then the default's, typed alone (functions/parameters.ts). Every parameter after one with a default has one too, since a call
 *   gives its arguments in order, as it does a variant's fields; a struct's fields, read as
 *   parameters (syntax/declarations/field-defaults.ts), are named in a literal, so any of them may
 *   have one.
 * - A rest parameter is the last, an `Array<T>` with no default (§6.1): a call it collects nothing
 *   into gives it an empty array.
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import { typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import {
  isFieldsFunction,
  takesArgumentsInOrder,
} from '../../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { isCallerParameter } from '../../../../syntax/declarations/functions.ts';
import type { Parameter } from '../../../../syntax/expressions/closures/parameters.ts';
import {
  parameterSite,
  patternCutShort,
  patternNamedType,
  writtenByReference,
} from '../../../../syntax/expressions/closures/parameters.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import { type Invalid, lastName } from '../../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { NamedType, TypeNode } from '../../../../syntax/types/index.ts';
import type { SignatureParameter } from '../../../check.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { takesTrailing } from '../../../resolution/choosing/binding/binding.ts';
import { optionalOf } from '../../../types/algebra/index.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { bodyValueOf } from '../../../types/type/functions/function-qualifiers.ts';
import {
  isPack,
  packRestSlot,
  type RestSlot,
} from '../../../types/type/functions/function-types.ts';
import {
  byReference,
  byValueWith,
  type Passing,
  plainValue,
} from '../../../types/type/functions/passing.ts';
import { nominalType, parameterType, type Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { arrayElement } from '../../../types/type/well-known.ts';
import { nominalEntityOf } from '../../../types/written/names/named-types.ts';
import { patternTypeOf } from '../../../types/written/patterns/pattern-types.ts';
import { misplacedWords } from '../../../types/written/written-words.ts';

/** Where a function's defaults are checked: one body, seeing each parameter once declared. */
export interface DefaultValues {
  /** Checks a default value against the parameter's declared type, if any; the value's type. */
  readonly check: (value: Expression, declared: Type | undefined) => Type;
  /** Makes a parameter visible to the defaults after it. */
  readonly declare: (parameter: Parameter, type: Type) => void;
}

/**
 * The parameters of `declaration`, their types resolved in its module; one writing none takes the
 * type `defaulted` gives it from its default, else the error type.
 */
export function declaredParameters(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
  defaulted: ((node: Parameter) => Type) | undefined,
): readonly SignatureParameter[] {
  let afterDefault = false;
  const inOrder = takesArgumentsInOrder(declaration);
  const parameters = declaration.parameters.filter((node) => node.kind === 'Parameter');
  // Its `__caller` follows the written ones, which alone decide what is last.
  const taken = declaration.caller === undefined ? parameters : [...parameters, declaration.caller];
  const declaredTypes = taken.map((node) =>
    writtenTypeOf(checker, module, node, (written) => checker.resolveType(module, written)),
  );
  const callback = callbackLast(declaration, parameters, declaredTypes);
  // Only a callback may follow an array's rest, which is then last but for it (§6.1).
  const restAt = parameters.length - (callback === undefined ? 1 : 2);
  return taken.flatMap((node, index) => {
    const site = {
      checker,
      module,
      report: (found: Diagnostic<AnchoredSpan>) => checker.report(module, found),
    };
    const passing = writtenPassing(node);
    checkPatternParameter(site, node, passing);
    const declared = declaredTypes[index];
    if (node.isRest) {
      const isLast =
        node === parameters.at(-1) ||
        (node === parameters[restAt] && declared !== undefined && !isPack(declared));
      checkRest(checker, module, { node, declared, isLast });
    }
    const { defaultValue } = node;
    const defaultBefore = afterDefault && inOrder && node !== callback;
    checkGiven(checker, module, node, {
      declared,
      defaultBefore,
      takesReference: passing.kind === 'reference',
    });
    afterDefault ||= defaultValue !== undefined;
    const valueType =
      declared === undefined && defaultValue !== undefined ? defaulted?.(node) : undefined;
    const type = declared ?? valueType ?? errorType;
    // A rest parameter's words are the parser's to refuse (2144), whatever its type.
    for (const misplaced of node.isRest ? [] : misplacedWords(node.words, type)) {
      site.report(misplaced);
    }
    return [signatureParameter(checker, node, type)];
  });
}

/**
 * The last of `parameters`, of types `declaredTypes`, where it is a callback, which parameters with
 * defaults and an array's rest may come before (§6.1), so a trailing lambda gives it after the
 * options (§6.5): where a call takes a trailing lambda for it (`takesTrailing`). A struct's or a
 * variant's fields keep their order, a field with a default trailing: a literal gives a struct's
 * by name, and a call pattern takes a variant's by position (§11.3), with no trailing lambda.
 */
function callbackLast(
  declaration: FunctionDeclaration,
  parameters: readonly Parameter[],
  declaredTypes: readonly (Type | undefined)[],
): Parameter | undefined {
  const slots = parameters.map((node, index) => ({
    hasDefault: node.defaultValue !== undefined,
    rest: node.isRest ? ({ kind: 'array' } as const) : undefined,
    type: declaredTypes[index],
  }));
  return isFieldsFunction(declaration) || !takesTrailing(slots) ? undefined : parameters.at(-1);
}

/**
 * Reports a parameter a call could leave without a value, after one with a default, one with no
 * type: neither written nor taken from a default (§6.1), and a `&` one with a default, a value
 * where `&` passes a place (§7.3).
 */
function checkGiven(
  checker: CheckerContext,
  module: ModuleId,
  node: Parameter,
  {
    declared,
    defaultBefore,
    takesReference,
  }: {
    readonly declared: Type | undefined;
    readonly defaultBefore: boolean;
    readonly takesReference: boolean;
  },
): void {
  const { span } = parameterSite(node);
  const name = node.name?.text;
  if (node.defaultValue === undefined && defaultBefore && !node.isRest) {
    checker.report(module, checkerDiagnostics.defaultMissing(span, name));
  }
  if (declared === undefined && node.defaultValue === undefined) {
    checker.report(module, checkerDiagnostics.parameterTypeMissing(span, name));
  }
  if (node.defaultValue !== undefined && takesReference) {
    checker.report(module, checkerDiagnostics.referenceDefault(node.defaultValue.span));
  }
}

/**
 * The parameters of `declaration` as written, a type taken from a default read as the error type.
 * It reports nothing, so it can stand for the parameters while their defaults reach them.
 */
export function writtenParameters(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
): readonly SignatureParameter[] {
  const resolve = (written: TypeNode) => checker.resolveType(module, written);
  return takenParametersOf(declaration).flatMap((node) => {
    if (node.kind === 'Invalid') {
      return [];
    }
    const type = writtenTypeOf(checker, module, node, resolve) ?? errorType;
    return [signatureParameter(checker, node, type)];
  });
}

/**
 * The type `node` is written with, as `resolve` resolves it: its annotation, or the type its pattern
 * names when that names a type, not a variant, which a pattern can fail on (§11.3).
 */
export function writtenTypeOf(
  checker: CheckerContext,
  module: ModuleId,
  node: Parameter,
  resolve: (written: TypeNode) => Type,
): Type | undefined {
  if (isCallerParameter(node)) {
    // The parser's `__caller` writes no type, which the prelude's `Caller` gives whatever the
    // module names so (parser/grammar/declarations/implicit-callers.ts).
    return optionalOf(checker.wellKnownType(wellKnown.caller) ?? errorType, checker.typeRules);
  }
  return resolvedOrCut(node, node.type ?? namedByPattern(checker, module, node), resolve);
}

/** `written` resolved; the error type where none is and the pattern names it by a name cut short. */
function resolvedOrCut(
  node: Parameter,
  written: TypeNode | undefined,
  resolve: (written: TypeNode) => Type,
): Type | undefined {
  if (written !== undefined) {
    return resolve(written);
  }
  return patternCutShort(node) ? errorType : undefined;
}

function namedByPattern(
  checker: CheckerContext,
  module: ModuleId,
  node: Parameter,
): NamedType | undefined {
  const named = patternNamedType(node);
  return named !== undefined &&
    checker.bindings.entityOf(module, lastName(named.path))?.kind === 'type'
    ? named
    : undefined;
}

/**
 * The type a nested function's parameter `node` is written with whole: its annotation, or the type
 * its pattern names with its type arguments; undefined where it is left to its place.
 */
export function wholeWrittenTypeOf(
  checker: CheckerContext,
  module: ModuleId,
  node: Parameter,
  resolve: (written: TypeNode) => Type,
): Type | undefined {
  return resolvedOrCut(node, node.type ?? wholeTypeNamedByPattern(checker, module, node), resolve);
}

/**
 * The type `node`'s pattern names whole: with its type arguments, or one that takes none. A
 * generic one named bare is left to what the parameter's place gives, a lambda's expected type.
 */
function wholeTypeNamedByPattern(
  checker: CheckerContext,
  module: ModuleId,
  node: Parameter,
): NamedType | undefined {
  const named = namedByPattern(checker, module, node);
  if (named === undefined || named.typeArguments.length > 0) {
    return named;
  }
  const entity = checker.bindings.entityOf(module, lastName(named.path));
  const generic = entity !== undefined && patternTypeOf(checker, entity).kind.startsWith('generic');
  return generic ? undefined : named;
}

/** Where a parameter's form is checked: its module, and where what it finds goes. */
interface ParameterSite {
  readonly checker: CheckerContext;
  readonly module: ModuleId;
  readonly report: (diagnostic: Diagnostic<AnchoredSpan>) => void;
}

/**
 * Reports a type written twice, as an annotation beside a pattern naming it, and a pattern taking
 * apart what `&` passes, a place (§6.1, §7.3), whether the parameter takes a reference as written
 * or as the function type a lambda is expected as gives it. A declared function's and a nested one's
 * parameters are held to both alike.
 */
export function checkPatternParameter(
  site: ParameterSite,
  node: Parameter,
  passing: Passing,
): void {
  const { checker, module } = site;
  const named = namedByPattern(checker, module, node);
  if (node.type !== undefined && named !== undefined) {
    const type = typeText(checker.resolveType(module, named));
    site.report(checkerDiagnostics.patternTypeTwice(node.type.span, type));
  }
  if (node.pattern !== undefined && passing.kind === 'reference') {
    site.report(checkerDiagnostics.patternByReference(node.pattern.span));
  }
}

function signatureParameter(
  checker: CheckerContext,
  node: Parameter,
  type: Type,
): SignatureParameter {
  return { node, type, passing: writtenPassing(node), rest: restSlotOf(checker, node, type) };
}

/**
 * How `node` takes its argument: as it writes it, by reference for `&T` or by value with its words;
 * else a lambda's as `expected`, its expected item, does, by value where it writes its type (§6.4).
 */
export function writtenPassing(node: Parameter, expected?: Passing): Passing {
  if (writtenByReference(node)) {
    return byReference;
  }
  if (node.words === undefined && expected !== undefined) {
    return node.type === undefined || expected.kind === 'value' ? expected : plainValue;
  }
  return byValueWith(node.words);
}

/** What a rest parameter of type `type` collects into: a pack's tuple, or an array of its items. */
function restSlotOf(checker: CheckerContext, node: Parameter, type: Type): RestSlot | undefined {
  if (!node.isRest) {
    return undefined;
  }
  return isPack(type)
    ? packRestSlot
    : { kind: 'array', item: arrayElement(checker, type) ?? errorType };
}

/**
 * Reports what a rest parameter breaks of its rules: last, an array or a pack, no default (§6.1).
 */
function checkRest(
  checker: CheckerContext,
  module: ModuleId,
  rest: { readonly node: Parameter; readonly declared: Type | undefined; readonly isLast: boolean },
): void {
  const { node, declared, isLast } = rest;
  const site = parameterSite(node);
  const name = node.name?.text ?? '';
  if (!isLast) {
    checker.report(module, checkerDiagnostics.restNotLast(site.span, name));
  }
  if (node.defaultValue !== undefined) {
    checker.report(module, checkerDiagnostics.restDefault(site.span, name));
  }
  const collects =
    declared === undefined ||
    declared.kind === 'error' ||
    isPack(declared) ||
    arrayElement(checker, declared) !== undefined;
  if (!collects) {
    const at = node.type?.span ?? site.span;
    checker.report(module, checkerDiagnostics.restNotArray(at, name, typeText(declared)));
  }
}

/**
 * What `declaration` declares its body produces: what `declaredBodyResult` reads of it, or, for
 * the function a declaration's fields read as, the value they make, which is never written: its
 * struct, or its variant's enum, over the declaration's own type parameters (§5.2, §5.3).
 */
export function declaredResultOf(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
): Type | undefined {
  if (!isFieldsFunction(declaration)) {
    return declaredBodyResult(checker, declaration, (node) => checker.resolveType(module, node));
  }
  const { fieldsOwner } = declaration;
  const owner = 'struct' in fieldsOwner ? fieldsOwner.struct : fieldsOwner.enumeration;
  const parameters = typeParametersOf(owner.typeParameters).map(parameterType);
  return nominalType(nominalEntityOf(checker, owner), parameters);
}

/**
 * What the body of `declaration` must produce, when its result is declared: the result itself, or,
 * where an async head spells the future its call gives, `Future<T, K>`'s `T` (proposal 8, Rule 2).
 * Undefined when the result is to be inferred.
 */
export function declaredBodyResult(
  checker: CheckerContext,
  declaration: Pick<FunctionDeclaration, 'qualifiers' | 'returnType'>,
  resolve: (node: TypeNode) => Type,
): Type | undefined {
  if (declaration.returnType === undefined) {
    return undefined;
  }
  return bodyValueOf(checker, declaration.qualifiers, resolve(declaration.returnType));
}

/**
 * Every parameter a call of `declaration` fills, in order: the written ones, then its `__caller`
 * where it takes one.
 */
export function takenParametersOf(
  declaration: Pick<FunctionDeclaration, 'parameters' | 'caller'>,
): readonly (Parameter | Invalid)[] {
  const { parameters, caller } = declaration;
  return caller === undefined ? parameters : [...parameters, caller];
}

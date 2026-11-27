/**
 * What every subject's presenter works from and says (present.ts): the request, read once, and
 * an item's own part of the list, before the list ranks it.
 *
 * What accepting a callable or a variant with fields writes depends on the place: only where a
 * value or a pattern is written does a name open its call, a variant's as a function's (§5.3),
 * never in an import, a type or a declared name; an annotation is a struct's value, in braces.
 * Where a function value is expected that the call's result doesn't fit, a function or a variant
 * with fields is that value, its name alone (§6.4). A `(` or `{` already after the cursor on its
 * line is the call's or the literal's own, so the name is written alone there; one on a later line
 * starts a statement of its own (a tuple, a block).
 */

import type { VariantMember } from '../../../../compiler/checker/check.ts';
import {
  bindValue,
  isBinding,
} from '../../../../compiler/checker/resolution/choosing/binding/binding.ts';
import { expectedFunction } from '../../../../compiler/checker/types/fitting/expected.ts';
import { sameNormalForm } from '../../../../compiler/checker/types/identity/identity.ts';
import { kindOfFunction } from '../../../../compiler/checker/types/marks/function-kinds.ts';
import { sendableSend } from '../../../../compiler/checker/types/type/functions/function-qualifiers.ts';
import { functionType } from '../../../../compiler/checker/types/type/functions/function-types.ts';
import type { Type } from '../../../../compiler/checker/types/type/index.ts';
import { simpleMark } from '../../../../compiler/checker/types/type/mark-orders.ts';
import { errorType } from '../../../../compiler/checker/types/type/primitives.ts';
import {
  type FieldsFunction,
  fieldsFunctionOf,
} from '../../../../compiler/syntax/declarations/field-defaults.ts';
import { hasDefault, isRestField } from '../../../../compiler/syntax/declarations/fields.ts';
import { isMethod } from '../../../../compiler/syntax/declarations/function-roles.ts';
import type { FunctionDeclaration } from '../../../../compiler/syntax/declarations/functions.ts';
import type { Variant } from '../../../../compiler/syntax/declarations/type-declarations.ts';
import { typeParametersOf } from '../../../../compiler/syntax/declarations/type-parameters.ts';
import type { TokenKind } from '../../../../compiler/syntax/tokens/index.ts';
import { codeTokensOf } from '../../reading/tokens.ts';
import type { Cursor } from '../cursor.ts';
import { expectedTypeAt } from '../expected.ts';
import type { Place, PlaceKind } from '../place.ts';
import type { Completion, RankGroup } from './item.ts';

/** A request as presenters read it. */
export interface Presenting {
  readonly cursor: Cursor;
  readonly place: Place;
  /** Whether the place writes a value or a pattern, which a call or a struct's braces may open. */
  readonly writesValue: boolean;
  /**
   * The kind of the token after the name being written on its line, which may open its call or
   * braces.
   */
  readonly follows: TokenKind | undefined;
  /** The type expected of what is written at the place (../expected.ts). */
  readonly expected: Type | undefined;
}

/** What a presenter says of one item: everything but its name and its place in the list. */
export interface Shown extends Omit<Completion, 'name' | 'rank' | 'preselect'> {
  /** Where a name a scope offers comes from. */
  readonly group?: RankGroup;
  /** Its order within its group; absent counts as 0. */
  readonly priority?: number;
  /** Its place among kin its declaration orders (`Rank.order`). */
  readonly order?: number;
  /**
   * The types of the values accepting it writes: a variable's, a call's result, a variant's enum.
   */
  readonly gives?: readonly Type[];
}

const valuePlaces: ReadonlySet<PlaceKind> = new Set<PlaceKind>([
  'grammar',
  'callArgument',
  'member',
  'literalField',
  'pattern',
  'annotation',
]);

/** The request at `cursor` in `place`, as presenters read it. */
export function presentingAt(cursor: Cursor, place: Place): Presenting {
  const end = cursor.name?.span.end ?? cursor.offset;
  const next = codeTokensOf(cursor.tree).find(({ span }) => span.start >= end);
  const onLine =
    next !== undefined && !cursor.tree.source.text.slice(end, next.span.start).includes('\n');
  return {
    cursor,
    place,
    writesValue: valuePlaces.has(place.kind),
    follows: onLine ? next.kind : undefined,
    expected: expectedTypeAt(cursor, place),
  };
}

/**
 * Whether a value of `found` fits the type expected at the place. An erroneous type fits nothing,
 * and `Never`, which fits everywhere, tells nothing about where it belongs.
 */
export function fitsExpected({ cursor, expected }: Presenting, found: Type): boolean {
  return (
    expected !== undefined &&
    expected.kind !== 'error' &&
    found.kind !== 'error' &&
    !(found.kind === 'primitive' && found.name === 'Never') &&
    cursor.checker.fitOf(found, expected) !== undefined
  );
}

/** A parameter as a function value's type binds it (§6.4): its type, and how it may be left. */
interface ValueParameter {
  readonly type: Type;
  readonly reference: boolean;
  readonly hasDefault: boolean;
  readonly isRest: boolean;
}

/** A function named as a value: what it takes, what its call gives and the mark of its code. */
interface ValueFunction {
  readonly parameters: readonly ValueParameter[];
  readonly result: Type;
  readonly mark: Type;
}

/**
 * Where a function value is expected, the expected type when the function fits it as a value (§6.4),
 * as checking binds one: by position, trailing parameters left to their defaults and a rest taken
 * as one array, each matching the expected parameter exactly; then its type as a value fits the
 * expected one, its result into a future and its mark by their orders. Nothing otherwise, a generic
 * one among them, whose instance only checking finds.
 */
function givenAsValue(
  presenting: Presenting,
  { parameters, result, mark }: ValueFunction,
): readonly Type[] {
  const { cursor, expected } = presenting;
  const shape = expectedFunction(expected);
  if (shape === undefined || expected === undefined || shape.pack !== undefined) {
    return [];
  }
  const slots = parameters.map((parameter) => ({
    hasDefault: parameter.hasDefault,
    rest: parameter.isRest ? { kind: 'array' as const } : undefined,
  }));
  const binding = bindValue(
    slots,
    shape.parameters.map(() => ({})),
  );
  if (!isBinding(binding)) {
    return [];
  }
  const takesExactly = binding.every(
    (bound, index) =>
      bound?.kind !== 'argument' ||
      sameNormalForm(
        shape.parameters[bound.index]?.type ?? errorType,
        parameters[index]?.type ?? errorType,
      ),
  );
  const value = functionType({
    send: sendableSend,
    mark,
    parameters: parameters
      .filter((_parameter, index) => binding[index]?.kind === 'argument')
      .map(({ type, reference }) => ({ type, reference })),
    result,
  });
  return takesExactly && cursor.checker.fitOf(value, expected) !== undefined ? [expected] : [];
}

/** `givenAsValue` of a declared function: none for a generic one or a method. */
export function functionGivenAsValue(
  presenting: Presenting,
  declaration: FunctionDeclaration,
): readonly Type[] {
  const { checker } = presenting.cursor;
  if (typeParametersOf(declaration.typeParameters).length > 0 || isMethod(declaration)) {
    return [];
  }
  const defaults = checker.lookup.parameterDefaultsOf(declaration);
  const parameters = checker.parametersOf(declaration).map(({ node, type, reference }, index) => ({
    type,
    reference,
    hasDefault: defaults[index] === true,
    isRest: node.isRest,
  }));
  return givenAsValue(presenting, {
    parameters,
    result: checker.resultOf(declaration),
    mark: kindOfFunction(checker, declaration),
  });
}

/** `givenAsValue` of a variant's constructor at its enum's type `enumType` (§5.3). */
export function variantGivenAsValue(
  presenting: Presenting,
  variant: VariantMember,
  enumType: Type,
): readonly Type[] {
  const parameters = variant.fields.map(({ type, declared }) => ({
    type,
    reference: false,
    hasDefault: declared !== undefined && hasDefault(declared.node),
    isRest: declared !== undefined && isRestField(declared.node),
  }));
  if (parameters.length === 0) {
    return [];
  }
  const making = constructorOf(variant, enumType);
  const mark =
    making === undefined ? simpleMark : kindOfFunction(presenting.cursor.checker, making);
  return givenAsValue(presenting, { parameters, result: enumType, mark });
}

/** The function constructing `variant` of `enumType`'s enum (§5.3), whose kind its fields give. */
function constructorOf(variant: VariantMember, enumType: Type): FieldsFunction | undefined {
  const declaration = enumType.kind === 'nominal' ? enumType.entity.declaration : undefined;
  if (declaration?.kind !== 'EnumDeclaration') {
    return undefined;
  }
  const node = declaration.variants.find(
    (each): each is Variant => each.kind === 'Variant' && each.name.text === variant.name,
  );
  return node === undefined ? undefined : fieldsFunctionOf(declaration, node);
}

/**
 * Accepting a callable named `name`: its call, the cursor between the parentheses, and its
 * signature shown; in a pattern, a variant's call pattern, whose fields' names are listed next. A
 * name is an identifier, so it holds nothing a snippet escapes.
 */
export function called(presenting: Presenting, name: string): Partial<Shown> {
  const { writesValue, follows } = presenting;
  return writesValue && follows !== '('
    ? {
        insert: { kind: 'snippet', snippet: `${name}($0)` },
        next: writesPattern(presenting) ? 'completion' : 'signatureHelp',
      }
    : { commit: ['('] };
}

/** Whether the place writes a pattern: one starting, or a variant qualified in one. */
function writesPattern({ place }: Presenting): boolean {
  return place.kind === 'pattern' || (place.kind === 'member' && place.names === 'variant');
}

/**
 * Accepting a function or a variant with fields, either of which may be named as a value (§6.4):
 * where a function value is expected that none of `results`, what its call gives, fits, the name
 * alone; else its call.
 */
export function calledOrNamed(
  presenting: Presenting,
  name: string,
  results: readonly Type[],
): Partial<Shown> {
  const namesValue =
    !writesPattern(presenting) &&
    expectedFunction(presenting.expected) !== undefined &&
    !results.some((result) => fitsExpected(presenting, result));
  return namesValue ? { commit: ['('] } : called(presenting, name);
}

/**
 * Accepting a variant: with fields, its call, unless a `{` follows the name, whose text is then
 * left as written; a variant without fields is a value, its name alone (§5.3).
 */
export function constructed(
  presenting: Presenting,
  name: string,
  { hasFields, enums }: { readonly hasFields: boolean; readonly enums: readonly Type[] },
): Partial<Shown> {
  return hasFields && presenting.follows !== '{' ? calledOrNamed(presenting, name, enums) : {};
}

/** Accepting a struct as an annotation's value: with fields, its braces, listed next (§5.5). */
export function annotationValue(
  { writesValue, follows }: Presenting,
  name: string,
  hasFields: boolean,
): Partial<Shown> {
  return writesValue && hasFields && follows !== '{'
    ? { insert: { kind: 'snippet', snippet: `${name}{$0}` }, next: 'completion' }
    : {};
}

/** An item's documentation, where the docstring is there. */
export function documented(doc: string | undefined): Pick<Shown, 'documentation'> {
  return doc === undefined ? {} : { documentation: doc };
}

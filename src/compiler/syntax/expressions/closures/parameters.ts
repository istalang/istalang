/**
 * Parameter nodes (§6.1) and how one reads as written: what a diagnostic about it points at, and
 * the type its pattern names. A parameter binds a name, a pattern, or both; the checker,
 * the binder and the tools all read those two through here, so a pattern parameter has one reading.
 *
 * A pattern names its parameter's type when it is a struct pattern written with its type,
 * `Point{x, y}` or `Pair<Int, String>{first, second}`, parentheses aside. A `struct{…}` or tuple
 * pattern names none, so its parameter takes its type from an annotation, a default or the
 * function type a lambda is expected as.
 */

import type { Pattern } from '../../patterns/index.ts';
import { patternHead, targetNames, unparenthesizedPattern } from '../../patterns/readings.ts';
import type { StructPattern } from '../../patterns/structs.ts';
import { cutShort, type Identifier, type Invalid, type NodeOf } from '../../tree/node.ts';
import type { NamedType, TypeNode } from '../../types/index.ts';
import { unparenthesizedType } from '../../types/readings.ts';
import type { ParameterWords } from '../../types/signatures.ts';
import type { Expression } from '../index.ts';

/** What a diagnostic about `parameter` points at: its name, or else the pattern it is instead. */
export function parameterSite(parameter: Parameter): Identifier | Pattern {
  return parameter.name === undefined ? parameter.pattern : parameter.name;
}

/** The names `parameter` binds: its pattern's, then its own, which names the whole argument. */
export function parameterNames(
  parameter: Pick<Parameter, 'name' | 'pattern'>,
): readonly Identifier[] {
  const parts = parameter.pattern === undefined ? [] : targetNames(parameter.pattern);
  return parameter.name === undefined ? parts : [...parts, parameter.name];
}

/**
 * The type `parameter`'s pattern names, as written; undefined for a name or a pattern naming none.
 */
export function patternNamedType(parameter: Parameter): NamedType | undefined {
  return typingPattern(parameter)?.type;
}

/** The default values `parameters` write, in order. */
export function defaultValuesOf(
  parameters: readonly (Parameter | Invalid)[],
): readonly Expression[] {
  return parameters.flatMap((parameter) =>
    parameter.kind === 'Parameter' && parameter.defaultValue !== undefined
      ? [parameter.defaultValue]
      : [],
  );
}

/**
 * The struct pattern heading `parameter`'s pattern, parentheses aside, which names the parameter's
 * type when it is written with one.
 */
export function typingPattern(parameter: Parameter): StructPattern | undefined {
  const pattern = unparenthesizedPatternOf(parameter);
  return pattern?.kind === 'StructPattern' ? pattern : undefined;
}

/** Whether `parameter`'s pattern names its type by a name cut short, which the parser reported. */
export function patternCutShort(parameter: Parameter): boolean {
  const pattern = unparenthesizedPatternOf(parameter);
  const head = pattern === undefined ? undefined : patternHead(pattern);
  return head !== undefined && cutShort(head.path);
}

function unparenthesizedPatternOf(parameter: Parameter): Pattern | undefined {
  return parameter.pattern === undefined ? undefined : unparenthesizedPattern(parameter.pattern);
}

/** Whether `node` is written as taking a reference, `&T` (§7.3), parentheses aside. */
export function writtenByReference(node: Parameter): boolean {
  return node.type !== undefined && unparenthesizedType(node.type).kind === 'ReferenceType';
}

interface ParameterParts extends NodeOf<'Parameter'> {
  /** `mut`, `esc` or both before it, which every part a pattern binds shares (§6.1). */
  readonly words: ParameterWords | undefined;
  /** `...name`, collecting the remaining arguments. */
  readonly isRest: boolean;
  /**
   * Added by the parser, written by no text: a function's `__context`, holding its `__caller`
   * (§6.1, proposal 24). No argument reaches it, and no signature, key, start or editor shows it; a type parameter's twin is
   * `TypeBinder.isImplicit`.
   */
  readonly isImplicit: boolean;
  readonly type: TypeNode | undefined;
  readonly defaultValue: Expression | undefined;
}

/**
 * What a parameter binds (§6.1): a name, the whole argument's, and a pattern that takes the
 * argument apart when the body is entered. A plain parameter is a name alone; `Point{x, y} as p`
 * is both, the `as` name being the parameter's; `Point{x, y}` is a pattern alone, which no named
 * argument reaches. A bare name is never a pattern, so a name has one home.
 */
export type ParameterBinding =
  | { readonly name: Identifier; readonly pattern: Pattern | undefined }
  | { readonly name: undefined; readonly pattern: Pattern };

export type Parameter = ParameterParts & ParameterBinding;

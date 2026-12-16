/**
 * How a function reads in an editor: a signature as source would declare it, built from its
 * checked parameters and result (`fn Pair.swap<A, B>(self: Pair<A, B>) -> Pair<B, A>`), with
 * where each parameter's text stands in it, for signature help to mark. Hover, signature help and
 * completion all show a function through this, so they never disagree on how one reads.
 *
 * Types read as messages spell them (checker types/text/type-text.ts). A default value reads as
 * `…`, since its text may span lines; a type parameter reads as its binder writes it, with the
 * condition it is known by and its default (`fn f<T: Cmp, K in Keys = "a">`, proposal 22). A
 * parameter's pattern reads as written, on one line, with its `as` name (§6.1); one naming its type
 * (`Point{x, y}`) shows no type beside it, as source writes none.
 */

import type { Checker, SignatureParameter } from '../../../compiler/checker/check.ts';
import {
  functionTypeParts,
  slotText,
  typeText,
} from '../../../compiler/checker/types/text/type-text.ts';
import { outcomeOf } from '../../../compiler/checker/types/type/functions/futures.ts';
import { plainValue } from '../../../compiler/checker/types/type/functions/passing.ts';
import { type FunctionType, parameterType } from '../../../compiler/checker/types/type/index.ts';
import { programModule } from '../../../compiler/program/modules.ts';
import {
  typeParametersOf,
  writtenTypeParametersOf,
} from '../../../compiler/syntax/declarations/binders.ts';
import { declaredFunctionName } from '../../../compiler/syntax/declarations/field-defaults.ts';
import {
  type FunctionDeclaration,
  functionWords,
  headModifiers,
  writtenMarkOf,
} from '../../../compiler/syntax/declarations/functions.ts';
import { patternNamedType } from '../../../compiler/syntax/expressions/closures/parameters.ts';
import type { Pattern } from '../../../compiler/syntax/patterns/index.ts';
import { modifiersText } from '../../../compiler/syntax/tokens/words/modifiers.ts';
import { parameterWordsText } from '../../../compiler/syntax/tokens/words/parameter-words.ts';
import { awaits } from '../../../compiler/syntax/tokens/words/qualifiers.ts';
import type { SyntaxTree } from '../../../compiler/syntax/tree/index.ts';
import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { namedTypeText } from '../../../compiler/syntax/types/readings.ts';
import { textOf } from '../../../foundation/text/span.ts';

/** A signature's text, and where each parameter's text stands in it. */
export interface Signature {
  readonly label: string;
  readonly parameters: readonly ParameterLabel[];
}

/** Offsets into a signature's label, the end excluded. */
type ParameterLabel = readonly [start: number, end: number];

/** The signature `declaration` declares. */
export function signatureOf(checker: Checker, declaration: FunctionDeclaration): Signature {
  const { qualifiers, typeParameters } = declaration;
  const mark = writtenMarkOf(declaration);
  const generics = typeParametersOf(writtenTypeParametersOf(typeParameters)).map((parameter) => {
    const bound = checker.lookup.boundTextOf(parameterType(parameter)) ?? parameter.name.text;
    const given =
      parameter.defaultType === undefined ? '' : ` = ${typeText(checker.defaultTypeOf(parameter))}`;
    return `${parameter.isPack ? '...' : ''}${bound}${given}`;
  });
  const head = [
    // A caller sees no difference in an extern, so its signature leaves `extern` out.
    modifiersText(
      { ...headModifiers(declaration), extern: undefined },
      mark === undefined ? undefined : namedTypeText(mark),
    ),
    `${functionWords(declaration)} `,
    declaredFunctionName(declaration),
    generics.length === 0 ? '' : `<${generics.join(', ')}>`,
  ].join('');
  const { tree } = programModule(checker.program, checker.moduleOf(declaration));
  const defaults = checker.lookup.parameterDefaultsOf(declaration);
  const parameters = checker
    .parametersOf(declaration)
    .map((parameter, index) => parameterText(tree, parameter, defaults[index] === true));
  const result = checker.resultOf(declaration);
  // An async head says its call gives a future, so it spells what its body gives (§6.4).
  const written = awaits(qualifiers) ? outcomeOf(checker, result) : result;
  return joined(`${head}(`, parameters, `) -> ${typeText(written)}`);
}

/** The signature of a function value of `type`, whose parameters have types but no names. */
export function functionTypeSignature(type: FunctionType): Signature {
  const { head, parameters, tail } = functionTypeParts(type);
  return joined(head, parameters, tail);
}

function parameterText(
  tree: SyntaxTree,
  parameter: SignatureParameter,
  hasDefault: boolean,
): string {
  const { node } = parameter;
  const { isRest, name, pattern } = node;
  const bound =
    pattern === undefined
      ? (name?.text ?? '')
      : `${patternText(tree, pattern)}${name === undefined ? '' : ` as ${name.text}`}`;
  const typedByPattern = node.type === undefined && patternNamedType(node) !== undefined;
  // A by-value parameter's words stand before its name, as written (§6.1); a `&` on its type.
  const { passing, type } = parameter;
  const words = passing.kind === 'value' ? parameterWordsText(passing) : '';
  const slot = { type, passing: passing.kind === 'value' ? plainValue : passing };
  const written = `${words}${isRest ? '...' : ''}${bound}${typedByPattern ? '' : `: ${slotText(slot)}`}`;
  return hasDefault ? `${written} = …` : written;
}

/** `pattern` as written, its line breaks and the indentation after them read as one space. */
function patternText(tree: SyntaxTree, pattern: Pattern): string {
  return textOf(tree.source, spanIn(tree, pattern.span)).replace(/\s*\n\s*/gu, ' ');
}

/** A signature whose label is `head`, its `parameters` joined by `, `, then `tail`. */
function joined(head: string, parameters: readonly string[], tail: string): Signature {
  const labels: ParameterLabel[] = [];
  let label = head;
  for (const [index, parameter] of parameters.entries()) {
    label += index === 0 ? '' : ', ';
    labels.push([label.length, label.length + parameter.length]);
    label += parameter;
  }
  return { label: `${label}${tail}`, parameters: labels };
}

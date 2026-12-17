/**
 * How a function reads in an editor: a signature as source would declare it, built from its
 * checked parameters and result (`fn Pair.swap<A, B>(self: Pair<A, B>) -> Pair<B, A>`), with
 * where each parameter's text stands in it, for signature help to mark. Hover, signature help and
 * completion all show a function through this, so they never disagree on how one reads; the fix
 * declaring an `implements` clause's missing members writes its stubs by it (proposal 29 §3).
 *
 * Types read as messages spell them (checker types/text/type-text.ts). A default value reads as
 * `…`, since its text may span lines; a type parameter reads as its binder writes it, with the
 * condition it is known by and its default (`fn f<T: Cmp, K in Keys = "a">`, proposal 22). A
 * parameter's pattern reads as written, on one line, with its `as` name (§6.1); one naming its type
 * (`Point{x, y}`) shows no type beside it, as source writes none.
 */

import type { Checker, SignatureParameter } from '../../../compiler/checker/check.ts';
import {
  noSubstitution,
  type Substitution,
  substitute,
} from '../../../compiler/checker/types/parts/substitution.ts';
import type { Naming } from '../../../compiler/checker/types/text/naming.ts';
import {
  functionTypeParts,
  slotText,
  typeTextAt,
} from '../../../compiler/checker/types/text/type-text.ts';
import { outcomeOf } from '../../../compiler/checker/types/type/functions/futures.ts';
import { plainValue } from '../../../compiler/checker/types/type/functions/passing.ts';
import {
  type FunctionType,
  type NominalType,
  parameterType,
  type Type,
} from '../../../compiler/checker/types/type/index.ts';
import { programModule } from '../../../compiler/program/modules.ts';
import {
  type TypeBinder,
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
import { staticName } from '../../../foundation/language/names/static-names.ts';
import { textOf } from '../../../foundation/text/span.ts';

/** A signature's text, and where each parameter's text stands in it. */
export interface Signature {
  readonly label: string;
  readonly parameters: readonly ParameterLabel[];
}

/** Offsets into a signature's label, the end excluded. */
type ParameterLabel = readonly [start: number, end: number];

/**
 * A trait's requirement as a type meeting the trait declares it (§8.2): `Self` and the trait's
 * parameters as `substitution` maps them to `self` and its arguments.
 */
export interface DeclaredFor {
  readonly self: NominalType;
  readonly substitution: Substitution;
}

/**
 * The signature `declaration` declares; or, `declaredFor` a type, the one its witness declares: a
 * static function named on the type, the type's own type parameters before the requirement's, and
 * no parameter default, since `…` is no code. `naming` is told of each declaration it names.
 */
export function signatureOf(
  checker: Checker,
  declaration: FunctionDeclaration,
  declaredFor?: DeclaredFor,
  naming?: Naming,
): Signature {
  const { owner, name, qualifiers, typeParameters } = declaration;
  const substitution = declaredFor?.substitution ?? noSubstitution;
  const mark = writtenMarkOf(declaration);
  const head = [
    // A caller sees no difference in an extern, so its signature leaves `extern` out.
    modifiersText(
      { ...headModifiers(declaration), extern: undefined },
      mark === undefined ? undefined : namedTypeText(mark),
    ),
    `${functionWords(declaration)} `,
    declaredFor === undefined || owner === undefined
      ? declaredFunctionName(declaration)
      : staticName(ownName(declaredFor.self), name.text),
    typeParametersText(
      checker,
      [
        ...(declaredFor === undefined ? [] : ownTypeParameters(declaredFor.self)),
        ...typeParametersOf(writtenTypeParametersOf(typeParameters)),
      ],
      { substitution, naming },
    ),
  ].join('');
  const { tree } = programModule(checker.program, checker.moduleOf(declaration));
  const defaults = checker.lookup.parameterDefaultsOf(declaration);
  const typed = (type: Type) => substitute(type, substitution, checker.typeRules);
  const parameters = checker
    .parametersOf(declaration)
    .map((parameter, index) =>
      parameterText(
        tree,
        { ...parameter, type: typed(parameter.type) },
        { hasDefault: declaredFor === undefined && defaults[index] === true, naming },
      ),
    );
  const result = typed(checker.resultOf(declaration));
  // An async head says its call gives a future, so it spells what its body gives (§6.4).
  const written = awaits(qualifiers) ? outcomeOf(checker, result) : result;
  return joined(`${head}(`, parameters, `) -> ${typeTextAt('type', written, naming)}`);
}

/**
 * The getter `name` giving `result` as `self`'s type declares it, meeting a trait's getter
 * requirement (§8.2): `fn get label<T: Shows>(self: Box<T>) -> String`.
 */
export function getterSignatureFor(
  checker: Checker,
  self: NominalType,
  { name, result }: { readonly name: string; readonly result: Type },
  naming?: Naming,
): string {
  const generics = typeParametersText(checker, ownTypeParameters(self), {
    substitution: noSubstitution,
    naming,
  });
  return `fn get ${name}${generics}(self: ${typeTextAt('type', self, naming)}) -> ${typeTextAt('type', result, naming)}`;
}

/**
 * `binders` as a head writes them, each with the condition it is known by, `substitution` applied,
 * and its default (`<T: Cmp, K in Keys = "a">`, proposal 22); empty for none.
 */
function typeParametersText(
  checker: Checker,
  binders: readonly TypeBinder[],
  {
    substitution,
    naming,
  }: { readonly substitution: Substitution; readonly naming?: Naming | undefined },
): string {
  const texts = binders.map((parameter) => {
    const bound =
      checker.lookup.boundTextOf(parameterType(parameter), substitution, naming) ??
      parameter.name.text;
    const defaultType = () =>
      substitute(checker.defaultTypeOf(parameter), substitution, checker.typeRules);
    const given =
      parameter.defaultType === undefined ? '' : ` = ${typeTextAt('type', defaultType(), naming)}`;
    return `${parameter.isPack ? '...' : ''}${bound}${given}`;
  });
  return texts.length === 0 ? '' : `<${texts.join(', ')}>`;
}

/** The type parameters `self`'s declaration writes. */
function ownTypeParameters(self: NominalType): readonly TypeBinder[] {
  return typeParametersOf(writtenTypeParametersOf(self.entity.declaration.typeParameters));
}

/** The name `self`'s declaration gives its type. */
function ownName(self: NominalType): string {
  return self.entity.declaration.name.text;
}

/** The signature of a function value of `type`, whose parameters have types but no names. */
export function functionTypeSignature(type: FunctionType): Signature {
  const { head, parameters, tail } = functionTypeParts(type);
  return joined(head, parameters, tail);
}

function parameterText(
  tree: SyntaxTree,
  parameter: SignatureParameter,
  { hasDefault, naming }: { readonly hasDefault: boolean; readonly naming?: Naming | undefined },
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
  const written = `${words}${isRest ? '...' : ''}${bound}${typedByPattern ? '' : `: ${slotText(slot, naming)}`}`;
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

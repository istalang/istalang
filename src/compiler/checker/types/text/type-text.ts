/**
 * How a type reads in messages (and M7's hovers): the way a programmer would write it,
 * `Pair<Int, String>`, `Int?`, `fn(Int) -> Bool`, `"draft" | "sent"`.
 *
 * Nominal types print their declared name without a module: inside a message the source location
 * already says where. A type written through an alias reads as the alias, with its arguments
 * (§4.6), as the programmer wrote it; any other anonymous struct reads as its fields, never as a
 * key, in braces, which take `struct` only where a condition stands, as a source writes them there
 * (proposal 22, decision 32). A recursive type reads as the alias it was written through, else as
 * its node's label. A function type reads as its head would write it, `sendable live fn(Int) -> Bool`, or as `Fn<(T,),
 * U, M>` where its mark or sendability is a variable no head's word spells. Types one message
 * spells together tell apart distinct type parameters of one name, and distinct nominal types of
 * one name (`typeTextsTogether`): each such type reads with its module's path,
 * `/lib/forms/form.Form`, and with its package's name and version where the two are copies of one
 * package (proposal 18). Each part prints where what holds it says (printing.ts), in parentheses
 * where it binds looser than its place (precedence.ts).
 */

import { selfType } from '../../../../foundation/language/well-known/index.ts';
import { type Handlers, handlerOf } from '../../../../foundation/structures/kind-table.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { TypeAliasDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import type { RestPattern } from '../../../syntax/patterns/index.ts';
import { modifiersText } from '../../../syntax/tokens/words/modifiers.ts';
import type { Site } from '../../../syntax/types/conditions.ts';
import { folded } from '../identity/folding.ts';
import { writtenTraitBounds } from '../identity/trait-bound-sets.ts';
import { type AliasUse, namedSpelling } from '../type/alias-uses.ts';
import { type MappedParts, type RecursiveType, unfoldRecursive } from '../type/computed-types.ts';
import { modifiersOf } from '../type/functions/function-qualifiers.ts';
import { passingText, plainValue } from '../type/functions/passing.ts';
import {
  type AnonymousStructType,
  type AnyType,
  type FunctionType,
  type NominalType,
  nominalType,
  type ParameterKey,
  type ParameterSlot,
  standingParameter,
  type TraitBound,
  type Type,
  type UnionType,
  type VariableType,
} from '../type/index.ts';
import { literalText } from '../type/literals.ts';
import {
  type ConvertedTrait,
  convertedParameterNameOf,
  traitNameOf,
} from '../type/traits/trait.ts';
import { tuplePassings } from '../type/tuples.ts';
import { holdsRecursion } from '../type/type-children.ts';
import { ownFutureValue, spelledAsFn, writtenFnSlots } from './function-spellings.ts';
import type { NamedDeclaration, Writing } from './naming.ts';
import {
  groupedAsMember,
  groupedAsOperand,
  groupedAsOwner,
  groupedBeforeOptional,
  type OperandSide,
  printsAsMeet,
  soleMemberBesideNone,
} from './precedence.ts';
import { alone, binderName, type Printing } from './printing.ts';
import { type PackagesOf, sharedNameReadings } from './shared-names.ts';

const noPackages: PackagesOf = () => undefined;

/**
 * `types` spelled for one message, each as `typeText` spells it, but for distinct types of one
 * name among what they print. Each type parameter after the first to print is primed (`T'`, `T''`),
 * as no name is written so, and the message tells them apart, a call's parameter from its
 * caller's; each nominal type another of them shares a name with reads with its module's path,
 * and with its package's name and version (`packageOf`) where they lie in more than one package
 * copy (shared-names.ts).
 */
export function typeTextsTogether(
  types: readonly Type[],
  packageOf: PackagesOf = noPackages,
): readonly string[] {
  const spelling = { parameters: new Map(), sharedNames: sharedNameReadings(types, packageOf) };
  return types.map((type) => textIn({ ...alone, spelling }, type));
}

/** `type` spelled where `site` assigns braces their kind, as `writing` serves source. */
export function typeTextAt(site: Site, type: Type, writing?: Writing): string {
  return textIn({ ...alone, site, writing }, type);
}

/** A recursive type no alias wrote, read as its body, itself `…` inside it. */
function unlabelledText(printing: Printing, type: RecursiveType): string {
  const node = type.graph.types[type.node] ?? type;
  if (printing.unfolding.has(node)) {
    return '…';
  }
  const unfolding = new Set([...printing.unfolding, node]);
  return textIn({ ...printing, unfolding }, unfoldRecursive(node));
}

/** `of.name`, an associated type as written (§5.2). */
function associatedText(printing: Printing, of: Type, name: string): string {
  return `${ownerText(printing, of)}.${name}`;
}

/** A type as it reads before `.` or `[`: parenthesized where it wouldn't bind tightest (§5.2). */
function ownerText(printing: Printing, type: Type): string {
  return groupedText(printing, type, groupedAsOwner(type));
}

/** `type` as written, in parentheses where `grouped`. */
function groupedText(printing: Printing, type: Type, grouped: boolean): string {
  const text = textIn(printing, type);
  return grouped ? `(${text})` : text;
}

/**
 * `type` as written and, when it was written through an alias, an associated type or a struct's
 * keys, what that names, `keyof(Settings) = "region" | "retries"`: what a tool shows of a type, so
 * a spelling never hides what it stands for (§4.6). A spelling naming only itself, an unreduced
 * one, shows once.
 */
export function writtenAndNamedText(type: Type): string {
  const written = typeText(type);
  if (namedSpelling(type) === undefined) {
    return written;
  }
  const named = typeText({ ...type, alias: undefined });
  return named === written ? written : `${written} = ${named}`;
}

/**
 * An `any` type as written (§8.3), the traits its traits extend left to them (`through`). One
 * naming a trait twice, the meet of two of its instantiations
 * neither holding the other (proposal 21, Rule 6), can be written only as that meet.
 */
function anyText(printing: Printing, type: AnyType): string {
  const written = writtenTraitBounds(type.traitBounds);
  return printsAsMeet(type)
    ? written.map((each) => `any(${traitBoundTextIn(printing, each)})`).join(' & ')
    : `any(${traitBoundsText(printing, written)})`;
}

/**
 * Trait bounds joined by `&`, the converted ones written together as the one shape their fields
 * make (`{ x: Int, y: Int }`), as `any` over that shape is written.
 */
function traitBoundsText(printing: Printing, traitBounds: readonly TraitBound[]): string {
  const entries = traitBounds.flatMap(({ trait, arguments: typeArguments }) =>
    trait.kind === 'ConvertedTrait' ? [convertedEntryText(printing, trait, typeArguments)] : [],
  );
  const declared = traitBounds.filter(({ trait }) => trait.kind !== 'ConvertedTrait');
  const shape = entries.length === 0 ? [] : [`{ ${entries.join(', ')} }`];
  return [...shape, ...declared.map((each) => traitBoundTextIn(printing, each))].join(' & ');
}

/** A converted trait's field as a shape entry, with the type its argument gives. */
function convertedEntryText(
  printing: Printing,
  trait: ConvertedTrait,
  [given]: readonly Type[],
): string {
  const text = given === undefined ? '_' : textIn({ ...printing, site: 'condition' }, given);
  return `${trait.field}: ${text}`;
}

/** A type of each kind as source would spell it, written through no alias. */
const textsOf: Handlers<Printing, Type, [], string> = {
  primitive: (_, type) => type.name,
  nominal: nominalTypeText,
  anonymous: anonymousText,
  recursive: (printing, type) => {
    const label = type.graph.labels[type.node];
    return label === undefined ? unlabelledText(printing, type) : spellingTextIn(printing, label);
  },
  tuple: (printing, type) => {
    const passings = tuplePassings(type);
    const items = type.elements.map(
      (each, index) => `${passingText(passings[index] ?? plainValue)}${textIn(printing, each)}`,
    );
    return `(${items.join(', ')}${type.elements.length === 1 ? ',' : ''})`;
  },
  function: (printing, type) => {
    const { head, parameters, tail } = functionPartsIn(printing, type);
    return `${head}${parameters.join(', ')}${tail}`;
  },
  parameter: (printing, type) =>
    keyedText(printing, type.declaration, type.memberOf, type.declaration),
  variable: variableText,
  any: anyText,
  literal: (_, type) => literalText(type.value),
  union: unionText,
  meet: (printing, type) =>
    type.parts.map((part) => operandText(printing, part, 'meet')).join(' & '),
  difference: (printing, type) =>
    `${operandText(printing, type.of, 'of')} - ${operandText(printing, type.minus, 'minus')}`,
  associated: (printing, type) => associatedText(printing, type.of, type.name),
  field: (printing, type) => `${ownerText(printing, type.of)}[${textIn(printing, type.key)}]`,
  keys: (printing, type) => keysText(printing, type.of, type.without),
  mapped: mappedText,
  match: (printing, type) =>
    type.owner === undefined
      ? parameterizedText(printing, namedText(printing, type.declaration), type.arguments)
      : associatedText(
          printing,
          nominalType(type.owner, type.arguments),
          type.declaration.name.text,
        ),
  error: () => '?',
};

/**
 * `type` as source would spell it. Extern keys spell types too (definition/keys/extern-key.ts), but
 * apart on purpose: they are a persisted identity, and must never follow a change of wording here.
 */
export function typeText(type: Type): string {
  return textIn(alone, type);
}

/** `given` as source would spell it where `printing` prints it. */
function textIn(printing: Printing, given: Type): string {
  // A type equal to a recursive alias, as what one unfolds to is, reads as that alias.
  const type = namedSpelling(given) === undefined && holdsRecursion(given) ? folded(given) : given;
  const alias = namedSpelling(type);
  if (alias !== undefined) {
    return spellingTextIn(printing, alias);
  }
  // A written meet no value is of, `T & (Int,)` at `T = Int`, reads as written, never as `Never`.
  if (type.kind === 'primitive' && type.name === 'Never' && type.alias?.kind === 'operator') {
    const { operator, operands } = type.alias;
    if (operator === '&') {
      return operands.map((part) => operandText(printing, part, 'meet')).join(' & ');
    }
  }
  return handlerOf(textsOf, type)(printing, type);
}

function textsIn(printing: Printing, types: readonly Type[]): string[] {
  return types.map((type) => textIn(printing, type));
}

/**
 * A function type's text in parts, joined `head + parameters.join(', ') + tail`, so signature help
 * can mark each parameter: as its head would write it, `sendable live fn(Int) -> Bool`, or as `Fn`
 * where a slot is a variable (`fnParts`).
 */
export function functionTypeParts(type: FunctionType): FunctionTextParts {
  return functionPartsIn(alone, type);
}

interface FunctionTextParts {
  readonly head: string;
  readonly parameters: readonly string[];
  readonly tail: string;
}

function functionPartsIn(printing: Printing, type: FunctionType): FunctionTextParts {
  if (spelledAsFn(type)) {
    return fnParts(printing, type);
  }
  const parameters = parametersText(printing, type);
  // A function giving a future of its own kind is written as its header is (§6.4).
  const awaited = ownFutureValue(type);
  return {
    head: `${modifiersText(modifiersOf(type))}${awaited === undefined ? '' : 'async '}fn(`,
    parameters,
    tail: `) -> ${textIn(printing, awaited ?? type.result)}`,
  };
}

/** A function type's parameters as written, a pack last. */
function parametersText(printing: Printing, type: FunctionType): string[] {
  const parameters = type.parameters.map((slot) => slotTextIn(printing, slot));
  return type.pack === undefined
    ? parameters
    : [...parameters, `...${textIn(printing, type.pack)}`];
}

/**
 * `Fn<(A, B), R, Kind, Send>` in parts: the tuple of its parameters, `(A,)` for one, a pack bare,
 * then its result and the slots its defaults don't already give, `Never` and `Captures`.
 */
function fnParts(printing: Printing, type: FunctionType): FunctionTextParts {
  const rest = textsIn(printing, [type.result, ...writtenFnSlots(type)]).join(', ');
  if (type.pack !== undefined && type.parameters.length === 0) {
    return { head: 'Fn<', parameters: [textIn(printing, type.pack)], tail: `, ${rest}>` };
  }
  const parameters = parametersText(printing, type);
  const single = parameters.length === 1 && type.pack === undefined ? ',' : '';
  return { head: 'Fn<(', parameters, tail: `${single}), ${rest}>` };
}

/** A parameter's type as written: `&T` for one passed by reference (§7.3), `mut T` with words. */
export function slotText(slot: ParameterSlot, writing?: Writing): string {
  return slotTextIn({ ...alone, writing }, slot);
}

function slotTextIn(printing: Printing, { type, passing }: ParameterSlot): string {
  return `${passingText(passing)}${textIn(printing, type)}`;
}

/**
 * A trait bound as written, of an `any` type or a type known by its bounds: its trait's own `Self`,
 * standing for each value's own type, is the default it came from, so trailing ones are left out
 * (`Iterable<Int>`).
 */
export function traitBoundText(traitBound: TraitBound, writing?: Writing): string {
  return traitBoundTextIn({ ...alone, writing }, traitBound);
}

function traitBoundTextIn(
  printing: Printing,
  { trait, arguments: typeArguments }: TraitBound,
): string {
  if (trait.kind === 'ConvertedTrait') {
    return `{ ${convertedEntryText(printing, trait, typeArguments)} }`;
  }
  const isOwnSelf = (type: Type | undefined) =>
    type?.kind === 'parameter' && type.declaration === trait;
  let written = typeArguments.length;
  while (written > 0 && isOwnSelf(typeArguments[written - 1])) {
    written -= 1;
  }
  printing.writing?.naming?.(trait);
  const inCondition: Printing = { ...printing, site: 'condition' };
  return parameterizedText(inCondition, traitNameOf(trait), typeArguments.slice(0, written));
}

/** The name `declaration` gives, `printing`'s naming told of it. */
function namedText(printing: Printing, declaration: NamedDeclaration): string {
  printing.writing?.naming?.(declaration);
  return declaration.name.text;
}

function nominalTypeText(printing: Printing, type: NominalType): string {
  const { entity } = type;
  const name = namedText(printing, entity.declaration);
  const reads = printing.spelling?.sharedNames.get(entity);
  const text = parameterizedText(printing, reads?.name ?? name, type.arguments);
  return reads?.label === undefined ? text : `${text} (${reads.label})`;
}

/**
 * A union as written, its members in the order first written (§4.2): `T?` for `T | None`, and a
 * function type member in parentheses, since its result would take what follows it, as is a meet or
 * a difference before `?`, which binds tighter than either.
 */
function unionText(printing: Printing, type: UnionType): string {
  const only = soleMemberBesideNone(type);
  if (only === undefined) {
    return type.members
      .map((each) => groupedText(printing, each, groupedAsMember(each)))
      .join(' | ');
  }
  return `${groupedText(printing, only, groupedBeforeOptional(only))}?`;
}

/** `type` as a part of a meet, or as the left (`of`) or right (`minus`) side of a difference. */
function operandText(printing: Printing, type: Type, side: OperandSide): string {
  return groupedText(printing, type, groupedAsOperand(type, side));
}

/**
 * The keys of a struct type not known yet that its trait bounds don't name: `keyof(S)`, less the
 * names also left out, as a mapped entry's or a rest's (§5.2): `keyof(S) - ("a" | "b")`.
 */
function keysText(printing: Printing, of: Type, without: readonly string[]): string {
  const keys = `keyof(${textIn(printing, of)})`;
  const names = without.map((name) => JSON.stringify(name)).join(' | ');
  if (without.length === 0) {
    return keys;
  }
  return without.length === 1 ? `${keys} - ${names}` : `${keys} - (${names})`;
}

/** A mapped struct type as written: `{ id: String, [F in keyof(S)]: S[F]? }` (§5.2). */
function mappedText(printing: Printing, type: MappedParts): string {
  const named = type.named.map((field) => `${field.name}: ${textIn(printing, field.type)}`);
  const ranging = `${boundName(type.parameter)} in ${textIn(printing, type.keys)}`;
  const mapped = `[${ranging}]: ${textIn(printing, type.value)}`;
  return bracesText(printing, [...named, mapped]);
}

/** An anonymous struct as written, its fields in the name order it keeps them in (§5.2). */
function anonymousText(printing: Printing, type: AnonymousStructType): string {
  const entries = type.fields.map((field) => `${field.name}: ${textIn(printing, field.type)}`);
  return bracesText(printing, entries);
}

/** A struct type's braces around `entries`, `struct` before them where a condition stands. */
function bracesText({ site }: Printing, entries: readonly string[]): string {
  return `${site === 'condition' ? 'struct ' : ''}{ ${entries.join(', ')} }`;
}

function parameterizedText(
  printing: Printing,
  name: string,
  typeArguments: readonly Type[],
): string {
  return typeArguments.length === 0
    ? name
    : `${name}<${textsIn(printing, typeArguments).join(', ')}>`;
}

/**
 * A variable as source would spell what it stands for: a call's variable as its parameter, primed
 * apart from that parameter where both are printed together, as two parameters of one name are; an
 * expression's as `_`, an argument no type of its own is known for.
 */
function variableText(printing: Printing, { variable, memberOf }: VariableType): string {
  const standing = standingParameter(variable);
  return standing === undefined ? '_' : keyedText(printing, standing, memberOf, variable);
}

/**
 * A parameter keyed by `declaration` as source spells it, ranging over `within`, primed by
 * `identity` among the parameters of its name printed together.
 */
function keyedText(
  printing: Printing,
  declaration: ParameterKey,
  within: Type | undefined,
  identity: object,
): string {
  switch (declaration.kind) {
    case 'TraitDeclaration':
    case 'ConvertedTrait':
    case 'ShapeDeclaration':
      return selfType;
    case 'ConvertedParameter':
      return convertedParameterNameOf(declaration);
    case 'FieldHeader':
      return within === undefined ? 'keyof(…)' : textIn(printing, within);
    case 'TypeBinder':
      return binderName(printing, declaration, identity);
    case 'DefaultBody':
      return boundName(declaration.parameter);
    case 'NestedCondition':
      return '_';
    default:
      return boundName(declaration);
  }
}

/**
 * The name a parameter a declaration or a mapped type binds is written with; a struct pattern's
 * rest binds one for its keys unwritten, read as a mapped entry's conventional `F` (§11.3); a
 * recursive alias's placeholder reads as the alias.
 */
function boundName(declaration: TypeBinder | RestPattern | TypeAliasDeclaration): string {
  return declaration.kind === 'RestPattern' ? 'F' : declaration.name.text;
}

/** A spelling as source writes it: an alias with its arguments, an associated type, or keys. */
export function spellingText(alias: WrittenSpelling): string {
  return spellingTextIn(alone, alias);
}

type WrittenSpelling = Exclude<AliasUse, { kind: 'operator' }>;

function spellingTextIn(printing: Printing, alias: WrittenSpelling): string {
  switch (alias.kind) {
    case 'alias':
      return parameterizedText(printing, namedText(printing, alias.declaration), alias.arguments);
    case 'associated':
      return associatedText(printing, alias.of, alias.name);
    case 'keyof':
      return `keyof(${textIn(printing, alias.of)})`;
    default: {
      const unhandled: never = alias;
      return unhandled;
    }
  }
}

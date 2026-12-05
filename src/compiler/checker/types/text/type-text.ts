/**
 * How a type reads in messages (and M7's hovers): the way a programmer would write it,
 * `Pair<Int, String>`, `Int?`, `fn(Int) -> Bool`, `"draft" | "sent"`.
 *
 * Nominal types print their declared name without a module: inside a message the source location
 * already says where. A type written through an alias reads as the alias, with its arguments
 * (§4.6), as the programmer wrote it; any other anonymous struct reads as its fields, never as a
 * key, in braces, which take `struct` only where a condition stands, as a source writes them there
 * (proposal 22, decision 32). A recursive type reads as the alias it was written through, else as its node's label. A
 * function type reads as its head would write it, `sendable live fn(Int) -> Bool`, or as `Fn<(T,),
 * U, M>` where its mark or sendability is a variable no head's word spells. Types one message
 * spells together tell apart distinct type parameters of one name, and distinct nominal types of
 * one name (`typeTextsTogether`): each such type reads with its module's path,
 * `/lib/forms/form.Form`, and with its package's name and version where the two are copies of one
 * package (proposal 18).
 */

import { selfType } from '../../../../foundation/language/well-known/index.ts';
import { type Handlers, handlerOf } from '../../../../foundation/structures/kind-table.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { TypeAliasDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import type { RestPattern } from '../../../syntax/patterns/index.ts';
import { modifiersText } from '../../../syntax/tokens/words/modifiers.ts';
import type { BracesSite } from '../../../syntax/types/conditions.ts';
import { folded } from '../identity/folding.ts';
import { type AliasUse, namedSpelling } from '../type/alias-uses.ts';
import { type MappedParts, type RecursiveType, unfoldRecursive } from '../type/computed-types.ts';
import { modifiersOf } from '../type/functions/function-qualifiers.ts';
import {
  type AnonymousStructType,
  type AnyType,
  type FunctionType,
  type NominalEntity,
  type NominalType,
  nominalType,
  type ParameterKey,
  type ParameterSlot,
  standingParameter,
  type TraitBound,
  type Type,
  type TypeParameterType,
  type UnionType,
  type VariableType,
} from '../type/index.ts';
import { literalText } from '../type/literals.ts';
import { isPrimitive } from '../type/primitives.ts';
import {
  type ConvertedTrait,
  convertedParameterNameOf,
  traitNameOf,
} from '../type/traits/trait.ts';
import { holdsRecursion } from '../type/type-children.ts';
import { ownFutureValue, spelledAsFn, writtenFnSlots } from './function-spellings.ts';
import { type PackagesOf, type SharedNameReading, sharedNameReadings } from './shared-names.ts';

/** The unlabelled recursive types being printed as their bodies, each `…` where reached again. */
const printing = new Set<RecursiveType>();

/**
 * What the site of the type printing assigns braces (decision 32), so a struct type printed where a
 * condition stands takes `struct`: state beside `printing` and `spelling`, set by `typeTextAt` as a
 * source's sites set it, a bare operand's and a trait argument's a condition, a keyword's a type.
 */
let bracesSite: BracesSite = 'type';

/**
 * How the types one message spells together read apart (`typeTextsTogether`), while they print;
 * undefined while a type is spelled alone. The one state printing reads beside the recursive types
 * under way.
 */
let spelling: Spelling | undefined;

interface Spelling {
  /** The distinct type parameters of each name printed so far, in the order they first print. */
  readonly parameters: Map<string, object[]>;
  /** How each nominal type whose name another of them shares reads instead of its name alone. */
  readonly sharedNames: ReadonlyMap<NominalEntity, SharedNameReading>;
}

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
  spelling = { parameters: new Map(), sharedNames: sharedNameReadings(types, packageOf) };
  try {
    return types.map(typeText);
  } finally {
    spelling = undefined;
  }
}

/** `type` as `typeText` spells it, standing where `site` assigns braces their kind. */
export function typeTextAt(site: BracesSite, type: Type): string {
  return printedAt(site, () => typeText(type));
}

/** What `print` prints where `site` stands. */
function printedAt(site: BracesSite, print: () => string): string {
  const outer = bracesSite;
  bracesSite = site;
  try {
    return print();
  } finally {
    bracesSite = outer;
  }
}

/** A recursive type no alias wrote, read as its body, itself `…` inside it. */
function unlabelledText(type: RecursiveType): string {
  const node = type.graph.types[type.node] ?? type;
  if (printing.has(node)) {
    return '…';
  }
  printing.add(node);
  try {
    return typeText(unfoldRecursive(node));
  } finally {
    printing.delete(node);
  }
}

/** `of.name`, an associated type as written (§5.2). */
function associatedText(of: Type, name: string): string {
  return `${ownerText(of)}.${name}`;
}

/** A type as it reads before `.` or `[`: parenthesized where it wouldn't bind tightest (§5.2). */
function ownerText(type: Type): string {
  const text = typeText(type);
  const bindsLoosely =
    namedSpelling(type) === undefined &&
    (type.kind === 'union' ||
      type.kind === 'function' ||
      type.kind === 'difference' ||
      printsAsMeet(type));
  return bindsLoosely ? `(${text})` : text;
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
 * An `any` type as written (§8.3). One naming a trait twice, the meet of two of its instantiations
 * neither holding the other (proposal 21, Rule 6), can be written only as that meet.
 */
function anyText(type: AnyType): string {
  return printsAsMeet(type)
    ? type.constraints.map((constraint) => `any(${constraintText(constraint)})`).join(' & ')
    : `any(${constraintsText(type.constraints)})`;
}

/**
 * Constraints joined by `&`, the converted ones written together as the one shape their fields
 * make (`{ x: Int, y: Int }`), as `any` over that shape is written.
 */
function constraintsText(constraints: readonly TraitBound[]): string {
  const entries = constraints.flatMap(({ trait, arguments: typeArguments }) =>
    trait.kind === 'ConvertedTrait' ? [convertedEntryText(trait, typeArguments)] : [],
  );
  const declared = constraints.filter(({ trait }) => trait.kind !== 'ConvertedTrait');
  const shape = entries.length === 0 ? [] : [`{ ${entries.join(', ')} }`];
  return [...shape, ...declared.map(constraintText)].join(' & ');
}

/** A converted trait's field as a shape entry, with the type its argument gives. */
function convertedEntryText(trait: ConvertedTrait, [given]: readonly Type[]): string {
  return `${trait.field}: ${given === undefined ? '_' : typeTextAt('condition', given)}`;
}

/** Whether `type` reads as a meet: a meet, or an `any` type naming a trait twice (`anyText`). */
function printsAsMeet(type: Type): boolean {
  return type.kind === 'any'
    ? new Set(type.constraints.map(({ trait }) => trait)).size < type.constraints.length
    : type.kind === 'meet';
}

/** A type of each kind as source would spell it, written through no alias. */
const textsOf: Handlers<undefined, Type, [], string> = {
  primitive: (_, type) => type.name,
  nominal: (_, type) => nominalTypeText(type),
  anonymous: (_, type) => anonymousText(type),
  recursive: (_, type) => {
    const label = type.graph.labels[type.node];
    return label === undefined ? unlabelledText(type) : spellingText(label);
  },
  tuple: (_, type) =>
    `(${type.elements.map(typeText).join(', ')}${type.elements.length === 1 ? ',' : ''})`,
  function: (_, type) => {
    const { head, parameters, tail } = functionTypeParts(type);
    return `${head}${parameters.join(', ')}${tail}`;
  },
  parameter: (_, type) => parameterText(type),
  variable: (_, type) => variableText(type),
  any: (_, type) => anyText(type),
  literal: (_, type) => literalText(type.value),
  union: (_, type) => unionText(type),
  meet: (_, type) => type.parts.map((part) => operandText(part, 'meet')).join(' & '),
  difference: (_, type) => `${operandText(type.of, 'of')} - ${operandText(type.minus, 'minus')}`,
  associated: (_, type) => associatedText(type.of, type.name),
  field: (_, type) => `${ownerText(type.of)}[${typeText(type.key)}]`,
  keys: (_, type) => keysText(type.of, type.without),
  mapped: (_, type) => mappedText(type),
  match: (_, type) =>
    type.owner === undefined
      ? parameterizedText(type.declaration.name.text, type.arguments)
      : associatedText(nominalType(type.owner, type.arguments), type.declaration.name.text),
  error: () => '?',
};

/**
 * `type` as source would spell it. Extern keys spell types too (definition/keys/extern-key.ts), but
 * apart on purpose: they are a persisted identity, and must never follow a change of wording here.
 */
export function typeText(given: Type): string {
  // A type equal to a recursive alias, as what one unfolds to is, reads as that alias.
  const type = namedSpelling(given) === undefined && holdsRecursion(given) ? folded(given) : given;
  const alias = namedSpelling(type);
  if (alias !== undefined) {
    return spellingText(alias);
  }
  return handlerOf(textsOf, type)(undefined, type);
}

/**
 * A function type's text in parts, joined `head + parameters.join(', ') + tail`, so signature help
 * can mark each parameter: as its head would write it, `sendable live fn(Int) -> Bool`, or as `Fn`
 * where a slot is a variable (`fnParts`).
 */
export function functionTypeParts(type: FunctionType): {
  readonly head: string;
  readonly parameters: readonly string[];
  readonly tail: string;
} {
  if (spelledAsFn(type)) {
    return fnParts(type);
  }
  const parameters = type.parameters.map(slotText);
  if (type.pack !== undefined) {
    parameters.push(`...${typeText(type.pack)}`);
  }
  // A function giving a future of its own kind is written as its header is (§6.4).
  const awaited = ownFutureValue(type);
  return {
    head: `${modifiersText(modifiersOf(type))}${awaited === undefined ? '' : 'async '}fn(`,
    parameters,
    tail: `) -> ${typeText(awaited ?? type.result)}`,
  };
}

/**
 * `Fn<(A, B), R, Kind, Send>` in parts: the tuple of its parameters, `(A,)` for one, a pack bare,
 * then its result and the slots its defaults don't already give, `"simple"` and `"plain"`.
 */
function fnParts(type: FunctionType): ReturnType<typeof functionTypeParts> {
  const rest = [type.result, ...writtenFnSlots(type)].map(typeText).join(', ');
  if (type.pack !== undefined && type.parameters.length === 0) {
    return { head: 'Fn<', parameters: [typeText(type.pack)], tail: `, ${rest}>` };
  }
  const parameters = type.parameters.map(slotText);
  if (type.pack !== undefined) {
    parameters.push(`...${typeText(type.pack)}`);
  }
  const single = parameters.length === 1 && type.pack === undefined ? ',' : '';
  return { head: 'Fn<(', parameters, tail: `${single}), ${rest}>` };
}

/** A parameter's type as written: `&T` for one passed by reference (§7.3). */
export function slotText({ type, reference }: ParameterSlot): string {
  return `${reference ? '&' : ''}${typeText(type)}`;
}

/**
 * A constraint as written, of an `any` type or a type known by its bounds: its trait's own `Self`,
 * standing for each value's own type, is the default it came from, so trailing ones are left out
 * (`Iterable<Int>`).
 */
export function constraintText({ trait, arguments: typeArguments }: TraitBound): string {
  if (trait.kind === 'ConvertedTrait') {
    return `{ ${convertedEntryText(trait, typeArguments)} }`;
  }
  const isOwnSelf = (type: Type | undefined) =>
    type?.kind === 'parameter' && type.declaration === trait;
  let written = typeArguments.length;
  while (written > 0 && isOwnSelf(typeArguments[written - 1])) {
    written -= 1;
  }
  return printedAt('condition', () =>
    parameterizedText(traitNameOf(trait), typeArguments.slice(0, written)),
  );
}

function nominalTypeText(type: NominalType): string {
  const { entity } = type;
  const name = entity.declaration.name.text;
  const reads = spelling?.sharedNames.get(entity);
  const text = parameterizedText(reads?.name ?? name, type.arguments);
  return reads?.label === undefined ? text : `${text} (${reads.label})`;
}

/**
 * A union as written, its members in the order first written (§4.2): `T?` for `T | None`, and a
 * function type member in parentheses, since its result would take what follows it, as is a meet or
 * a difference before `?`, which binds tighter than either.
 */
function unionText(type: UnionType): string {
  const member = (each: Type) =>
    each.kind === 'function' && namedSpelling(each) === undefined
      ? `(${typeText(each)})`
      : typeText(each);
  const only = soleMemberBesideNone(type);
  if (only === undefined) {
    return type.members.map(member).join(' | ');
  }
  const operator =
    namedSpelling(only) === undefined && (printsAsMeet(only) || only.kind === 'difference');
  return operator ? `(${typeText(only)})?` : `${member(only)}?`;
}

/** What `type` prints `?` after: its one member beside `None`, if that is all it holds. */
function soleMemberBesideNone(type: UnionType): Type | undefined {
  const others = type.members.filter((each) => !isPrimitive(each, 'None'));
  const [only] = others;
  return others.length === 1 ? only : undefined;
}

/**
 * `type` as a part of a meet, or as the left (`of`) or right (`minus`) side of a difference, in
 * parentheses where it binds looser (proposal 21, Rule 6): `-` binds tighter than `&`, which binds
 * tighter than `|` and `->`, and `-` groups to the left.
 */
function operandText(type: Type, side: 'meet' | 'of' | 'minus'): string {
  const text = typeText(type);
  if (namedSpelling(type) !== undefined) {
    return text;
  }
  const loose =
    type.kind === 'function' ||
    (type.kind === 'union' && soleMemberBesideNone(type) === undefined) ||
    (printsAsMeet(type) && side !== 'meet') ||
    (type.kind === 'difference' && side === 'minus');
  return loose ? `(${text})` : text;
}

/**
 * The keys of a struct type not known yet that its constraints don't name: `keyof(S)`, less the
 * names also left out, as a mapped entry's or a rest's (§5.2): `keyof(S) - ("a" | "b")`.
 */
function keysText(of: Type, without: readonly string[]): string {
  const keys = `keyof(${typeText(of)})`;
  const names = without.map((name) => JSON.stringify(name)).join(' | ');
  if (without.length === 0) {
    return keys;
  }
  return without.length === 1 ? `${keys} - ${names}` : `${keys} - (${names})`;
}

/** A mapped struct type as written: `{ id: String, [F in keyof(S)]: S[F]? }` (§5.2). */
function mappedText(type: MappedParts): string {
  const named = type.named.map((field) => `${field.name}: ${typeText(field.type)}`);
  const mapped = `[${boundName(type.parameter)} in ${typeText(type.keys)}]: ${typeText(type.value)}`;
  return bracesText([...named, mapped]);
}

/** An anonymous struct as written, its fields in the name order it keeps them in (§5.2). */
function anonymousText(type: AnonymousStructType): string {
  return bracesText(type.fields.map((field) => `${field.name}: ${typeText(field.type)}`));
}

/** A struct type's braces around `entries`, `struct` before them where a condition stands. */
function bracesText(entries: readonly string[]): string {
  return `${bracesSite === 'condition' ? 'struct ' : ''}{ ${entries.join(', ')} }`;
}

function parameterizedText(name: string, typeArguments: readonly Type[]): string {
  return typeArguments.length === 0 ? name : `${name}<${typeArguments.map(typeText).join(', ')}>`;
}

/**
 * A type parameter's name: its own, `Self` for a trait's or a shape's; a field loop's key for the fields a
 * struct constraint leaves unnamed reads as the keys it ranges over (§11.2); a placeholder, which
 * settling replaces before any type is shown, as `_`.
 */
export function parameterText(type: TypeParameterType): string {
  return keyedText(type.declaration, type.memberOf, type.declaration);
}

/**
 * A variable as source would spell what it stands for: a call's variable as its parameter, primed
 * apart from that parameter where both are printed together, as two parameters of one name are; an
 * expression's as `_`, an argument no type of its own is known for.
 */
function variableText({ variable, memberOf }: VariableType): string {
  const standing = standingParameter(variable);
  return standing === undefined ? '_' : keyedText(standing, memberOf, variable);
}

/**
 * A parameter keyed by `declaration` as source spells it, ranging over `within`, primed by
 * `identity` among the parameters of its name printed together.
 */
function keyedText(declaration: ParameterKey, within: Type | undefined, identity: object): string {
  switch (declaration.kind) {
    case 'TraitDeclaration':
    case 'ConvertedTrait':
    case 'ShapeDeclaration':
      return selfType;
    case 'ConvertedParameter':
      return convertedParameterNameOf(declaration);
    case 'FieldHeader':
      return within === undefined ? 'keyof(…)' : typeText(within);
    case 'TypeBinder':
      return `${boundName(declaration)}${primesOf(declaration.name.text, identity)}`;
    case 'DefaultBody':
      return boundName(declaration.parameter);
    case 'NestedCondition':
      return '_';
    default:
      return boundName(declaration);
  }
}

/**
 * The primes telling `parameter` apart from the distinct parameters of its name printed before it
 * in the types spelled together: none for the first, `'` for the second, and so on.
 */
function primesOf(name: string, parameter: object): string {
  const together = spelling?.parameters;
  if (together === undefined) {
    return '';
  }
  const printed = together.get(name) ?? [];
  const before = printed.indexOf(parameter);
  if (before < 0) {
    together.set(name, [...printed, parameter]);
  }
  return "'".repeat(before < 0 ? printed.length : before);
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
export function spellingText(alias: Exclude<AliasUse, { kind: 'operator' }>): string {
  switch (alias.kind) {
    case 'alias':
      return parameterizedText(alias.declaration.name.text, alias.arguments);
    case 'associated':
      return associatedText(alias.of, alias.name);
    case 'keyof':
      return `keyof(${typeText(alias.of)})`;
    default: {
      const unhandled: never = alias;
      return unhandled;
    }
  }
}

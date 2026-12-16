/**
 * The keys the algebra knows types and questions by, and the one order it lists types in.
 *
 * - A type's identity key (../identity/type-keys/index.ts) reads no program's rules. A question's
 *   key is its positive and negative types' keys as two sets, so a question is one whatever order
 *   its types came in.
 * - An identity key numbers declarations by when their modules were first keyed, which differs
 *   between runs, so it orders nothing (note 3: never a creation counter). The algebra lists types
 *   by a key spelling each declaration by its module and name instead, unions' members sorted
 *   (`stableKeyOf`), the identity key ordering only declarations of one name in one module.
 * - A question walks its types in that order wherever it lists them (`canonical`): its positives
 *   and negatives, a union's members, a meet's parts. So one question walks its parts alike in
 *   every run, however it was asked or spelled, and stops at its search's cap alike (Rule 2).
 * - A set inside a type, a union's members, a meet's parts or an `any` type's traits, keeps the
 *   order it was written in, which only printing reads; its key sorts it, and of two parts one
 *   holding the other, its constructor keeps the first in the listing order (`byKey`), never the
 *   first written, so which parts make the type never depends on how it was spelled.
 */

import { compareOrdered } from '../../../../foundation/language/values/order.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import { typeKeys } from '../identity/type-keys/index.ts';
import type { IdentitySpelling } from '../identity/type-keys/structure.ts';
import type { ParameterKey, Type, Variable } from '../type/index.ts';
import {
  type ConvertedParameter,
  type ConvertedTrait,
  convertedParameterNameOf,
  traitNameOf,
} from '../type/traits/trait.ts';
import { typeChildren } from '../type/type-children.ts';

/** The key of the question whether `pos` without `neg` is empty. */
export function clauseKey(pos: readonly Type[], neg: readonly Type[]): string {
  return JSON.stringify([sortedKeys(pos), sortedKeys(neg)]);
}

function sortedKeys(types: readonly Type[]): readonly string[] {
  return [...new Set(types.map((type) => typeKeys.typeKey(type)))].sort(compareOrdered);
}

/**
 * Declarations spelled by their module and name, the same in every run (the banner): a trait and a
 * type parameter, which know no module, by their name and where they are written; a variable by
 * the parameter it stands for and the node it stands at, never by when it was made.
 */
const namedIdentities: IdentitySpelling = {
  entity: (entity) => `${entity.module}.${entity.declaration.name.text}`,
  trait: (trait) =>
    trait.kind === 'ConvertedTrait' ? convertedName(trait) : placed(trait.name.text, trait),
  parameter: (type, key) => `'${parameterName(type.declaration)}${memberOfText(type, key)}`,
  variable: (type, key) => `?${variableName(type.variable)}${memberOfText(type, key)}`,
  unreduced: (type, key) => `${type.kind}(${typeChildren(type).map(key).join(',')})`,
};

/**
 * A converted trait, or its parameter, by its fields, which name it in every run: it is written
 * nowhere (types/type/traits/trait.ts).
 */
function convertedName(key: ConvertedTrait | ConvertedParameter): string {
  return key.kind === 'ConvertedTrait' ? traitNameOf(key) : convertedParameterNameOf(key);
}

/**
 * `name` at where `node` is written: its segment's kind and its offset there, which no run changes;
 * the segment itself has no name a key could spell.
 */
function placed(name: string, node: NodeOf<string>): string {
  return `${name}@${node.span.segment.kind}:${node.span.from}`;
}

/**
 * How a type parameter is spelled: by its name where it is written, else by its kind; a default's
 * closing placeholder by its parameter's, marked apart from it.
 */
function parameterName(declaration: ParameterKey): string {
  switch (declaration.kind) {
    case 'DefaultBody':
      return `=${parameterName(declaration.parameter)}`;
    case 'ConvertedTrait':
    case 'ConvertedParameter':
      return convertedName(declaration);
    case 'NestedCondition':
      return placed('_', declaration.node);
    default:
      return 'name' in declaration
        ? placed(declaration.name.text, declaration)
        : placed(declaration.kind, declaration);
  }
}

/** How a variable is spelled: by the parameter it stands for at its site, or by its expression. */
function variableName({ origin }: Variable): string {
  if (origin.of !== 'parameter') {
    return placed(origin.of === 'fields' ? 'fields' : origin.node.kind, origin.node);
  }
  const { site } = origin;
  const standing = parameterName(origin.standing);
  if (site.kind === 'unsited') {
    return standing;
  }
  const at = site.kind === 'agreeing' ? 'agreeing ' : '';
  return `${standing}:${at}${placed(site.node.kind, site.node)}`;
}

/** The ` in …` naming the union a parameter or variable stands for one member of, if any. */
function memberOfText(
  type: { readonly memberOf?: Type | undefined },
  key: (part: Type) => string,
): string {
  return type.memberOf === undefined ? '' : ` in ${key(type.memberOf)}`;
}

const stableKeys = new WeakMap<Type, string>();

/** `type`'s key with each declaration spelled by its module and name (the banner). */
function stableKeyOf(type: Type): string {
  return memo(stableKeys, type, () => typeKeys.keyWith(type, namedIdentities, stableKeyOf));
}

/** Two types in the listing order (the banner). */
export function byKey(first: Type, second: Type): number {
  return (
    compareOrdered(stableKeyOf(first), stableKeyOf(second)) ||
    compareOrdered(typeKeys.typeKey(first), typeKeys.typeKey(second))
  );
}

/** `types` in the listing order, each type once (the banner). */
export function canonical(types: readonly Type[]): readonly Type[] {
  const keys = new Set<string>();
  return [...types].sort(byKey).filter((type) => {
    const key = typeKeys.typeKey(type);
    if (keys.has(key)) {
      return false;
    }
    keys.add(key);
    return true;
  });
}

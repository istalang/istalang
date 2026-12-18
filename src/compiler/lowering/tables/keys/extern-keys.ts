/**
 * What crosses the host boundary spelled (§17.4, docs/arch/definition.md, "Externs"): the key
 * binding an extern to its native or a startable function to what a host starts it by, and the type
 * a host extern provides as declared, both persisted by stores and host tables across deploys. So
 * their spelling is stored, the std's keys in test/golden/extern-keys.txt, held from 1.0 on (its
 * test), rendered by `externKey` and `keyTypeText` (definition/keys/extern-key.ts); this module
 * only projects the checker's types onto `KeyType`.
 *
 * - The projection is lossy on purpose, and its own walk: it leaves out a function type's `&`
 *   parameters, sendability and pack and spells `T | None` as `/std/prelude.Optional<T>`, as keys
 *   did before those were types, so no key changes. A Definition identifies types by table keys
 *   (names.ts), never by these.
 * - A type holding recursion is spelled as its signature writes it, which no alias written
 *   elsewhere changes: the alias written, else the alias its graph labels it with, else, a cycle no
 *   alias names, its table key.
 */

import {
  type ExternSignature,
  externKey,
  type KeyType,
} from '../../../../definition/keys/extern-key.ts';
import { knownTypeKey } from '../../../../definition/keys/native-keys.ts';
import { holdingPathText } from '../../../../foundation/language/values/constant-data.ts';
import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import { type Handlers, handlerOf } from '../../../../foundation/structures/kind-table.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import {
  declaredNameOf,
  qualifiedNameOf,
  qualifiedTraitNameOf,
} from '../../../checker/surface/qualified-names.ts';
import { folded } from '../../../checker/types/identity/folding.ts';
import { optionalInner } from '../../../checker/types/identity/identity.ts';
import { typeText } from '../../../checker/types/text/type-text.ts';
import type { DeclaredAliasUse } from '../../../checker/types/type/alias-uses.ts';
import { persistenceOf } from '../../../checker/types/type/functions/code-kinds.ts';
import type {
  AnonymousStructType,
  FunctionType,
  ParameterSlot,
  TupleType,
  Type,
  UnionType,
} from '../../../checker/types/type/index.ts';
import { literalText } from '../../../checker/types/type/literals.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Parameter } from '../../../syntax/expressions/closures/parameters.ts';
import type { VariableDeclaration } from '../../../syntax/statements/index.ts';
import type { LoweringChecker } from '../../declared-types.ts';
import type { StartTarget } from '../entries.ts';
import { tableKey } from './names.ts';

/** A lambda a constant holds, which a host starts as a function of its own. */
type HeldLambda = Extract<StartTarget, { kind: 'heldLambda' }>;

/** A parameter as a key spells it: its type, whether by `&`, and its node when declared. */
interface KeyedParameter extends Pick<ParameterSlot, 'type' | 'passing'> {
  readonly node?: Pick<Parameter, 'isRest'>;
}

/**
 * The key binding `named`, taking `parameters`, across the host boundary (§17.4): an extern to its
 * native, or a startable function to what a host starts it by. Both are spelled alike: module,
 * name, and the declared parameter types; a lambda a constant holds is named by the constant's
 * name, its place in the value spelled after it (`page.open`).
 */
export function keyOf(
  checker: LoweringChecker,
  named: FunctionDeclaration | VariableDeclaration | HeldLambda,
  parameters: readonly KeyedParameter[],
  typeArguments: readonly Type[] = [],
): string {
  const signature: ExternSignature = {
    ...keyNameOf(checker, named),
    typeArguments: typeArguments.map((type) => keyType(checker, type)),
    parameters: parameters.map((parameter) => ({
      type: keyType(checker, parameter.type),
      passing: passingOf(parameter),
    })),
  };
  return externKey(signature);
}

/** The module and name a key spells `named` by. */
function keyNameOf(
  checker: LoweringChecker,
  named: FunctionDeclaration | VariableDeclaration | HeldLambda,
): Pick<ExternSignature, 'module' | 'name'> {
  if (named.kind !== 'heldLambda') {
    return declaredNameOf(checker, named);
  }
  const { module, name } = declaredNameOf(checker, named.constant);
  return { module, name: `${name}${holdingPathText(named.path)}` };
}

function passingOf(parameter: KeyedParameter): 'value' | 'reference' | 'rest' {
  if (parameter.passing.kind === 'reference') {
    return 'reference';
  }
  return parameter.node?.isRest === true ? 'rest' : 'value';
}

/** How the types a type is built from are spelled. */
type PartKeyType = (part: Type) => KeyType;

/** `type` as keys spell it: whole where it is recursive (the banner), else by its parts. */
export function keyType(checker: LoweringChecker, type: Type): KeyType {
  const part = (each: Type): KeyType => keyType(checker, each);
  return recursiveKeyType(checker, type, part) ?? ownKeyType(checker, type, part);
}

/** A recursive type as its signature writes it (the banner); undefined for any other type. */
function recursiveKeyType(
  checker: LoweringChecker,
  type: Type,
  part: PartKeyType,
): KeyType | undefined {
  const recursive = folded(type);
  if (recursive.kind !== 'recursive') {
    return undefined;
  }
  const label = recursive.graph.labels[recursive.node];
  const alias =
    (recursive.alias?.kind === 'alias' ? recursive.alias : undefined) ??
    (label?.kind === 'alias' ? label : undefined);
  return alias === undefined
    ? { kind: 'literal', text: tableKey(checker, recursive) }
    : aliasKeyType(checker, alias, part);
}

/** A type through `alias`, as `/std/prelude.Optional<T>` is spelled (§4.6). */
function aliasKeyType(
  checker: LoweringChecker,
  alias: DeclaredAliasUse,
  part: PartKeyType,
): KeyType {
  return {
    kind: 'named',
    name: qualifiedNameOf(checker, alias.declaration),
    arguments: alias.arguments.map(part),
  };
}

/** A union as keys spell it: `T | None` as `/std/prelude.Optional<T>`, any other by its members. */
function unionKeyType(type: UnionType, part: PartKeyType): KeyType {
  const inner = optionalInner(type);
  return inner === undefined || inner.kind === 'union'
    ? { kind: 'union', members: type.members.map(part) }
    : knownTypeKey(wellKnown.optional, part(inner));
}

/** A tuple, an anonymous struct or a function type as keys spell it: by its parts. */
function structureKeyType(
  type: TupleType | AnonymousStructType | FunctionType,
  part: PartKeyType,
): KeyType {
  switch (type.kind) {
    case 'tuple':
      return { kind: 'tuple', elements: type.elements.map(part) };
    case 'anonymous':
      return {
        kind: 'anonymous',
        fields: type.fields.map((field) => ({ name: field.name, type: part(field.type) })),
      };
    default:
      return {
        kind: 'function',
        persistence: persistenceOf(type.mark),
        parameters: type.parameters.map((parameter) => part(parameter.type)),
        result: part(type.result),
      };
  }
}

/** What spelling one type's own structure reads: the checker, and how its parts are spelled. */
interface KeySpelling {
  readonly checker: LoweringChecker;
  readonly part: PartKeyType;
}

/** A computed type, which instantiation has reduced before lowering spells it. */
const computedAlready = (): never => unreachable('An instantiated type is computed already.');

/** The structure of a type of each kind as keys spell it (`ownKeyType`). */
const ownKeyTypes: Handlers<KeySpelling, Type, [], KeyType> = {
  primitive: (_, type) => ({ kind: 'primitive', name: type.name }),
  parameter: (_, type) => ({ kind: 'parameter', name: typeText(type) }),
  variable: () => unreachable('A variable of an open system reached lowering.'),
  any: ({ checker, part }, type) => ({
    kind: 'any',
    traits: type.traitBounds.map(({ trait, arguments: typeArguments }) => ({
      kind: 'named',
      name: qualifiedTraitNameOf(checker, trait),
      arguments: typeArguments.map(part),
    })),
  }),
  nominal: ({ checker, part }, type) => ({
    kind: 'named',
    name: qualifiedNameOf(checker, type.entity.declaration),
    arguments: type.arguments.map(part),
  }),
  tuple: ({ part }, type) => structureKeyType(type, part),
  anonymous: ({ part }, type) => structureKeyType(type, part),
  function: ({ part }, type) => structureKeyType(type, part),
  literal: (_, type) => ({ kind: 'literal', text: literalText(type.value) }),
  union: ({ part }, type) => unionKeyType(type, part),
  recursive: () => unreachable('A recursive type is spelled whole or as what it unfolds to.'),
  associated: computedAlready,
  field: computedAlready,
  keys: computedAlready,
  mapped: computedAlready,
  match: computedAlready,
  error: () => unreachable('An extern with an unresolved type reached lowering.'),
  meet: ({ part }, type) => ({ kind: 'meet', parts: type.parts.map(part) }),
  difference: ({ part }, type) => ({
    kind: 'difference',
    of: part(type.of),
    minus: part(type.minus),
  }),
};

/** `type`'s own structure as keys spell it, each type it is built from spelled by `part`. */
function ownKeyType(checker: LoweringChecker, type: Type, part: PartKeyType): KeyType {
  return handlerOf(ownKeyTypes, type)({ checker, part }, type);
}

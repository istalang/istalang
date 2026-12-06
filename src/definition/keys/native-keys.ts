/**
 * How a natives table spells its keys: the builders the std and the primitive operations name their
 * types and functions with, read through `externKey` (extern-key.ts), so a table's keys and
 * lowering's never drift apart.
 */

import { staticName } from '../../foundation/language/names/static-names.ts';
import type { PrimitiveName } from '../../foundation/language/primitives.ts';
import {
  qualifiedName,
  type WellKnownDeclaration,
  wellKnown,
  wellKnownName,
} from '../../foundation/language/well-known/index.ts';
import type { Persistence } from '../../foundation/language/well-known/marks.ts';
import { stdModulePath } from '../../foundation/language/well-known/std-paths.ts';
import { externKey, type KeyParameter, type KeyType } from './extern-key.ts';

/** A primitive type, as a key spells it. */
function primitiveKey(name: PrimitiveName): KeyType {
  return { kind: 'primitive', name };
}

/** A type as a natives table writes it: a key type, or a primitive's name. */
type WrittenType = KeyType | PrimitiveName;

/** A named type, module-qualified, with its type arguments: `/std/time.Time`, `/std/prelude.Array<T>`. */
function namedKey(name: string, ...typeArguments: readonly WrittenType[]): KeyType {
  return { kind: 'named', name, arguments: typeArguments.map(typeOf) };
}

/**
 * A function type, as a key spells it: `ista fn() -> /std/prelude.Future<T, /std/prelude.Ista>`, its kind where it
 * has one, an async one's result as the future it gives; a key doesn't tell sendable apart.
 */
export function functionKey(
  parameters: readonly WrittenType[],
  result: WrittenType,
  persistence?: Persistence,
): KeyType {
  return {
    kind: 'function',
    persistence,
    parameters: parameters.map(typeOf),
    result: typeOf(result),
  };
}

/** A type parameter of the extern's own, as declared: the `T` of `/std/prelude.Array<T>`. */
export function parameterKey(name: string): KeyType {
  return { kind: 'parameter', name };
}

/** A well-known type as a key spells it, with its type arguments: `/std/prelude.Array<T>`. */
export function knownTypeKey(
  declaration: WellKnownDeclaration,
  ...typeArguments: readonly WrittenType[]
): KeyType {
  return namedKey(wellKnownName(declaration), ...typeArguments);
}

/** `Future<T, K>` as a key spells it: what a call of kind `kind` giving `value` gives. */
export function futureKey(value: WrittenType, kind: Persistence): KeyType {
  return knownTypeKey(wellKnown.future, value, knownTypeKey(wellKnown[kind]));
}

/** A parameter the extern takes by `&`, as a natives table writes it (§7.3). */
interface ReferenceKey {
  readonly reference: KeyType;
}

export function referenceKey(type: KeyType): ReferenceKey {
  return { reference: type };
}

/** A parameter as a natives table writes it: a type, a primitive's name or a `referenceKey`. */
export type NativeParameter = WrittenType | ReferenceKey;

/**
 * The key of extern `name` of `module` taking `parameters`, as a natives table writes it: each a
 * type taken by value, or one `referenceKey` marks as taken by `&`.
 */
function nativeKey(
  module: string,
  name: string,
  ...parameters: readonly NativeParameter[]
): string {
  return externKey({
    module,
    name,
    parameters: parameters.map(keyParameterOf),
  });
}

function keyParameterOf(parameter: NativeParameter): KeyParameter {
  if (typeof parameter !== 'string' && 'reference' in parameter) {
    return { type: parameter.reference, passing: 'reference' };
  }
  return { type: typeOf(parameter), passing: 'value' };
}

function typeOf(parameter: WrittenType): KeyType {
  return typeof parameter === 'string' ? primitiveKey(parameter) : parameter;
}

/** The keys of one std module's natives, each built from the module's name. */
export interface NativeKeys {
  /** Type `name` the module declares, with its type arguments: `/std/decimal.Decimal`. */
  readonly type: (name: string, ...typeArguments: readonly WrittenType[]) => KeyType;
  /** Function `name` taking `parameters`: `/std/time.at(/std/time.Time)`. */
  readonly of: (name: string, ...parameters: readonly NativeParameter[]) => string;
  /** Static function `name` of type `owner` taking `parameters`: `/std/time.Time.parse(String)`. */
  readonly ofStatic: (
    owner: string,
    name: string,
    ...parameters: readonly NativeParameter[]
  ) => string;
}

/** The keys of std module `module`'s natives, each spelled by its path, `/std/<module>`. */
export function nativeKeysOf(module: string): NativeKeys {
  const path = stdModulePath(module);
  return {
    type: (name, ...typeArguments) =>
      namedKey(qualifiedName({ module: path, name }), ...typeArguments),
    of: (name, ...parameters) => nativeKey(path, name, ...parameters),
    ofStatic: (owner, name, ...parameters) =>
      nativeKey(path, staticName(owner, name), ...parameters),
  };
}

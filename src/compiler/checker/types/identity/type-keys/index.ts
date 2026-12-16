/**
 * Keys for types, for the maps and sets that are keyed by type, and the one definition of type
 * identity: two types are the same type exactly when their keys are equal (../identity.ts).
 *
 * - Every key is spelled by one structural walk of a type (./structure.ts), its identities by
 *   the module's numbers (`identityOf`); a type's own key and its canonical key where it holds
 *   recursion (./keys.ts); its spelled key, with everything it is spelled with (./spelled.ts).
 * - An alias names no type of its own (§4.6), so no key mentions one.
 */

import type { FieldSource } from '../../type/conditions/conditions.ts';
import type { AnonymousStructType, Type } from '../../type/index.ts';
import { keyWith, numberedIdentities, ownKeyOf, typeKey } from './keys.ts';
import { sourceKey, spelledKey } from './spelled.ts';
import {
  type AnonymousStructKey,
  type IdentitySpelling,
  identityOf,
  structureKeyOf,
} from './structure.ts';

/** Keys for types, and the numbers for identities they are made of. */
export interface TypeKeys {
  /** A number for `object`'s identity, the same every time it is asked for. */
  readonly identityOf: (object: object) => number;
  /** The key of `type`. */
  readonly typeKey: (type: Type) => string;
  /**
   * The key of an anonymous struct, `typeKey`'s, which starts with `{`, as no other type's does; or
   * `~[` where the anonymous struct holds a recursive type, as a recursive type's key does.
   */
  readonly anonymousStructKey: (type: AnonymousStructType) => AnonymousStructKey;
  /** The key of `type`'s own structure, each type it is built from spelled by `partKey`. */
  readonly structureKey: (type: Type, partKey: (part: Type) => string) => string;
  /**
   * The key of `type` with each identity it names spelled by `spelling`, each type it is built
   * from that holds no recursion keyed by `partKey`: canonical where it holds recursion.
   */
  readonly keyWith: (
    type: Type,
    spelling: IdentitySpelling,
    partKey: (part: Type) => string,
  ) => string;
  /** The key of `type` with everything it is spelled with (the banner). */
  readonly spelledKey: (type: Type) => string;
  /** Where a field a spelled key names was declared, by its node's identity; empty for none. */
  readonly sourceKey: (source: FieldSource | undefined) => string;
}

/** The one numbering of identities every checker keys types by. */
export const typeKeys: TypeKeys = {
  identityOf,
  typeKey: ownKeyOf,
  anonymousStructKey: (type) => typeKey(type) as AnonymousStructKey,
  structureKey: (type, partKey) => structureKeyOf(type, numberedIdentities, partKey),
  keyWith,
  spelledKey,
  sourceKey,
};

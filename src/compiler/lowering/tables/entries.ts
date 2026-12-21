/**
 * The entries the function table holds besides what a call names directly, by kind, and how the
 * tables tell two of one kind apart (tables.ts `index`): each kind's identity, which the tables
 * prefix with the kind, so no two kinds share a key and none spells its prefix by hand. What each
 * kind lowers to is the kind table's (../entry-kinds.ts), which lowering composes above these.
 *
 * - A **pending** entry is lowered once, from the worklist, after it is first referenced.
 * - A **closing** entry switches over every variant of an `any` type's enum (§8.3): a dispatch on
 *   a value's own type, a conversion into another `any` type, or the read of a field a trait
 *   requires. It is first written once the worklist is empty, when lowering has reached every
 *   type converted into its `any` type so far (`closing`); like every entry reading an `any`
 *   type's variants, it is written again whenever a later entry converts another
 *   (function-table.ts). A dispatch on a union's members (§4.2) switches over a union's enum, whose
 *   variants are known, so it is written once.
 */

import {
  type HoldingPath,
  holdingPathText,
} from '../../../foundation/language/values/constant-data.ts';
import type { FunctionInstance } from '../../checker/surface/calls/witness-closing/index.ts';
import type { FunctionForm } from '../../checker/surface/declared/constants/constant-form.ts';
import type { AnyType, FunctionType, Type } from '../../checker/types/type/index.ts';
import type { GetterRequirement } from '../../checker/types/type/traits/trait-record.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type {
  ConstantDeclaration,
  ContextConstantDeclaration,
  ExternConstantDeclaration,
} from '../../syntax/declarations/index.ts';
import type { Dispatch } from '../calls/closed-calls.ts';
import type { LoweringChecker } from '../declared-types.ts';
import type { SideAnchor, SideCall } from '../synthesized/side-programs/side-calls.ts';
import type { EntryKeys } from './instances/entry-keys.ts';
import type { ConversionEntry, NestedInstance } from './instances/index.ts';
import type { NameParts } from './instances/instance-keys.ts';

/** An extern a host implements: a function, or a constant. */
export type HostExternDeclaration = FunctionDeclaration | ExternConstantDeclaration;

/**
 * What a host may start (§17.3): an instance of a top-level or static function, every type
 * parameter given an argument, or a lambda a top-level constant holds, at any place in its value.
 */
export type StartTarget = InstanceEntry | HeldLambda;

/** The entry of a top-level function's instance. */
export interface InstanceEntry {
  readonly kind: 'instance';
  readonly instance: FunctionInstance;
}

/**
 * A lambda a top-level constant holds (§17.3): the function value at `path` in its value, of `type`
 * there, its whole value where `path` is empty. A host starts it by the constant's key, `path`
 * spelled after its name.
 */
export interface HeldLambda {
  readonly kind: 'heldLambda';
  readonly constant: ConstantDeclaration;
  readonly path: HoldingPath;
  readonly form: FunctionForm;
  readonly type: FunctionType;
}

/** `name`, a name of `held`'s constant, followed by its place in the constant's value. */
export function heldName(name: string, held: HeldLambda): string {
  return `${name}${holdingPathText(held.path)}`;
}

/** The declaration `target` stands for. */
export function startDeclarationOf(target: StartTarget): FunctionDeclaration | ConstantDeclaration {
  return target.kind === 'instance' ? target.instance.declaration : target.constant;
}

/**
 * A function-table entry: a top-level function's instance, the entry of a native extern's instance
 * computing the defaults a call leaves out before calling it (§6.1), a nested instance, an extern a
 * host implements as its native sees it (synthesized/boundary/host-externs.ts), the read of an
 * extern constant, the wrapper a host starts a function through and the one encoding what it gives
 * (synthesized/boundary/starts/starts.ts), a context constant's accessor (§7.1), a conversion of
 * parts (functions/fits/), or a closing entry.
 */
export type LoweredEntry =
  | InstanceEntry
  | { readonly kind: 'externDefaults'; readonly instance: FunctionInstance }
  | { readonly kind: 'nested'; readonly nested: NestedInstance }
  | { readonly kind: 'hostNative'; readonly declaration: FunctionDeclaration }
  | {
      /** An extern constant's native, which its declared type is given with. */
      readonly kind: 'constantNative';
      readonly declaration: ExternConstantDeclaration;
      readonly type: Type;
    }
  | {
      readonly kind: 'externConstant';
      readonly declaration: ExternConstantDeclaration;
      readonly type: Type;
    }
  | { readonly kind: 'start'; readonly target: StartTarget }
  /**
   * A call a side program runs, as a start of its own keyed `key` (synthesized/side-programs/side-calls.ts),
   * lowered only in its side program, never in the module the build builds.
   */
  | {
      readonly kind: 'sideCall';
      readonly anchor: SideAnchor;
      readonly call: SideCall;
      readonly key: string;
    }
  | { readonly kind: 'contextConstant'; readonly declaration: ContextConstantDeclaration }
  | ConversionEntry
  | { readonly kind: 'dispatch'; readonly dispatch: Dispatch }
  | { readonly kind: 'anyConversion'; readonly from: AnyType; readonly to: AnyType }
  | {
      readonly kind: 'anyField';
      readonly on: AnyType;
      /** The trait requiring the field `getter` is, as an `any` type of it alone, as a dispatch's. */
      readonly through: AnyType;
      readonly getter: GetterRequirement;
      readonly result: Type;
    };

export type EntryKind = LoweredEntry['kind'];

/** An entry of kind `Kind`. */
export type EntryOf<Kind extends EntryKind> = Extract<LoweredEntry, { readonly kind: Kind }>;

/** How the tables tell an entry of one kind from the others of its kind. */
export interface EntryIdentity<Kind extends EntryKind> {
  /** What tells the entry apart within its kind: equal for two entries that are one. */
  readonly identity: (keys: EntryKeys, entry: EntryOf<Kind>) => string;
  /**
   * The source function the entry runs, as `==` reads its closures (§6.4), for an entry of a family
   * lowered from one declaration, lambda or local function; none for a body of its own.
   */
  readonly body?: {
    /** Equal for two entries of one family. */
    readonly key: (keys: EntryKeys, entry: EntryOf<Kind>) => string;
    /** The entry's name in parts, the places of which its family's members share. */
    readonly nameParts: (checker: LoweringChecker, entry: EntryOf<Kind>) => NameParts;
  };
  /** Whether the entry is closing: written first once the worklist is empty (the banner). */
  readonly closing?: true;
  /**
   * Whether the identity tells the entry apart only within its own program, spelling less than what
   * it runs: another program's entry of one key is another entry, so none is ever taken over
   * (std/std-reuse.ts).
   */
  readonly programLocal?: true;
}

/** Every kind's identity, as the kind table gives it. */
export type EntryIdentities = { readonly [Kind in EntryKind]: EntryIdentity<Kind> };

/** The identity of `entry`'s kind, typed for the entry as its union sees it. */
export function identityOf(
  identities: EntryIdentities,
  entry: LoweredEntry,
): EntryIdentity<EntryKind> {
  return identities[entry.kind] as EntryIdentity<EntryKind>;
}

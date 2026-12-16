/**
 * The JSON form model (§17.4; docs/arch/boundary.md): how the compiler derives the codecs of a type
 * that declares none of its own, which the checker decides (rules/boundary/json-forms.ts) and
 * lowering writes the derived codecs from, and what later phases may ask of codecs. It holds no
 * decisions beyond which trait means which direction, so the checker's surface (check.ts) and
 * lowering depend on it without depending on how codecs are found.
 */

import type { CodecHelper } from '../../../../foundation/language/well-known/codecs.ts';
import {
  type WellKnownDeclaration,
  wellKnown,
} from '../../../../foundation/language/well-known/index.ts';
import type { Asking } from '../../contexts/goals.ts';
import type { JsonFormless, Shortfall } from '../../types/type/conditions/shortfalls.ts';
import type {
  DifferenceType,
  FieldMember,
  LiteralType,
  NominalType,
  StructValueType,
  TupleType,
  Type,
} from '../../types/type/index.ts';
import type { FunctionCall, ResolvedCall } from '../calls/resolved-call.ts';

/** Which way a value crosses as JSON (§17.4): written to it, or read from it. */
export type JsonDirection = 'write' | 'read';

/** The trait of each direction (§8.4), whose one function is the codec. */
export const jsonTraits = {
  write: wellKnown.encodable,
  read: wellKnown.decodable,
} as const satisfies Record<JsonDirection, WellKnownDeclaration>;

/** How decoding fills a skipped field: omission selects its initializer, otherwise a Default witness runs. */
export type SkippedValue =
  | { readonly kind: 'initializer' }
  | { readonly kind: 'witness'; readonly call: ResolvedCall };

/** Each field crosses through its codec or is skipped. Its missing-key decision is already checked. */
export type JsonField = { readonly name: string; readonly type: Type; readonly key: string } & (
  | {
      readonly kind: 'key';
      readonly missing: { readonly kind: 'initializer' | 'none' | 'required' };
      /** A field's own codec in place of its type's: `@JsonBigInt`'s, an `Int` as its digits. */
      readonly codec: FieldCodec | undefined;
    }
  | { readonly kind: 'skipped'; readonly missing: SkippedValue }
);

/** A field's own codec (§17.4), by what it writes, with its calls each way. */
type FieldCodec = { readonly kind: 'bigInt' } & Readonly<Record<JsonDirection, FunctionCall>>;

/**
 * The key naming an enum value's variant in its JSON object (§17.4), which the json module's
 * helpers are given, so no field of a variant may take it.
 */
export const variantTagKey = '_type';

interface JsonVariant {
  readonly name: string;
  readonly fields: readonly JsonField[];
}

/**
 * What the compiler derives a type's codecs from, with the type, whose values the codecs take
 * apart and build. What a struct, an enum or a tuple holds crosses through its own codecs, found
 * as every witness is (§8.2).
 */
export type DerivedForm =
  | {
      readonly kind: 'record';
      readonly type: StructValueType;
      readonly fields: readonly JsonField[];
    }
  | { readonly kind: 'enum'; readonly type: NominalType; readonly variants: readonly JsonVariant[] }
  | { readonly kind: 'tuple'; readonly type: TupleType }
  /**
   * A literal type, or a union of literals (§4.3): each written as its base, through the base's
   * codec, and read back only as one of its literals, by the codec of each base in `groups` in
   * turn.
   */
  | { readonly kind: 'literals'; readonly type: Type; readonly groups: readonly LiteralGroup[] }

  /** A host type: whatever JSON its host gave it, handed back unchanged (§17.4). */
  | { readonly kind: 'host'; readonly type: NominalType }
  /**
   * A difference (proposal 21, Rule 6): written as its left side is, and read as it is, a value its
   * right side holds refused.
   */
  | { readonly kind: 'difference'; readonly type: DifferenceType };

/** The literals of a literals form that share a base, which reads them all. */
interface LiteralGroup {
  readonly base: Type;
  readonly literals: readonly LiteralType[];
}

/** What later phases ask of codecs: a derived form, a type's codec, a json-module helper call. */
export interface JsonFormQueries {
  /** The form `type`'s derived codecs are written from, which a type with derived codecs has. */
  readonly formOf: (type: Type) => DerivedForm;
  /**
   * The form `type`'s derived codecs would be written from; undefined when its codecs are declared
   * or it has none (a function type, a handle, a union other than an optional or of literals).
   */
  readonly derivedFormOf: (type: Type) => DerivedForm | undefined;
  /**
   * The call writing or reading `type`, which may name type parameters, then met by their
   * constraints; undefined when it has none. Writing is `json.encode<type>`, over the codec
   * writing `type`; reading is that codec. A disposable host type has them, to cross to its own
   * host, though it isn't Encodable or Decodable.
   */
  readonly codecOf: (type: Type, direction: JsonDirection) => ResolvedCall | undefined;
  /**
   * Whether `type` crosses as its text (§17.4's table): its reading codec, the witness the program
   * finds, does nothing but call the json module's `decodeText`, as `Decimal.fromJson` does.
   */
  readonly crossesAsText: (type: Type) => boolean;
  /** The fields entry that evaluates omitted initializers, specialized for the decoded type. */
  readonly fieldsCall: (type: NominalType, variant?: string) => FunctionCall;
  /** The call to the json module's helper `name` with `typeArguments`. */
  readonly callOf: (name: CodecHelper, typeArguments: readonly Type[]) => FunctionCall;
}

/**
 * The codec the compiler derives for a type, or what the type lacks to have one: what its form
 * says, or else, with nothing to say, the codec declared for it (undefined).
 */
export type DerivedCodec =
  | { readonly kind: 'derived'; readonly call: FunctionCall }
  | { readonly kind: 'lacking'; readonly missing: Shortfall | undefined };

/**
 * How the search meeting a codec trait judges a derived codec (resolution/conformance/): whether a
 * part meets a trait within it, and deciding a type's codec, which counts as found while it is
 * decided (coinductive), so a type holding itself crosses, and nothing found while that holds
 * outlives the type failing.
 */
export type CodecSearch = Pick<Asking, 'trait' | 'enter'>;

/** What meeting `Encodable` and `Decodable` asks, beside what later phases do. */
export interface JsonCodecs extends JsonFormQueries {
  /** The codec derived for `type`, which declares none, its parts judged within `search`. */
  readonly derivedOf: (type: Type, direction: JsonDirection, search: CodecSearch) => DerivedCodec;
  /**
   * The type's `default()` for a skipped field without its own initializer (§17.4).
   */
  readonly skippedValueOf: (field: FieldMember) => SkippedValue | undefined;
}

/** What a type of kind `of` lacks to cross as JSON, and why: "a JSON form, which …". */
export function noJsonFormText(of: JsonFormless): string {
  return `a JSON form, ${noJsonFormBecause[of]}`;
}

/** Why a type of each kind has no JSON form, after "a JSON form, ". */
const noJsonFormBecause = {
  function: 'which no function has',
  any: "which no 'any' type has",
  union: 'which a union has only as an optional or as literals',
  handle: 'which no handle has: it stays in its instance',
  host: 'which a host handle has only when a `dispose` makes it a resource',
} as const satisfies Record<JsonFormless, string>;

/**
 * Codecs (§8.4, §17.4; docs/arch/boundary.md): a type crosses as JSON through its `toJson` and
 * `fromJson`, what `Encodable` and `Decodable` require, found as any witness is (conformance.ts).
 * A struct, an enum, a tuple or a host type declaring neither has both derived by the compiler from
 * its form, decided here once per type, which lowering writes the derived codecs from.
 *
 * - A struct is an object of its fields, an enum the same with a tag naming the variant
 *   (`variantTagKey`), a tuple an array, a host type whatever JSON its host gave it, and a literal
 *   type or a union of literals its literal, as its base writes it, read back by each base's codec
 *   in turn: a literal's JSON says which it is. A difference crosses as its left side, and reading
 *   one refuses a value its right side holds (proposal 21, Rule 6).
 * - A union crosses only as `T | None`, through the json module's codecs of `T?`, or as literals:
 *   which member a value of any other union is would need a tag of its own, and how codecs read an
 *   untagged member is left open until codecs move into the language (§21).
 * - What a struct, an enum or a tuple holds crosses through its own codecs, which are coherent
 *   witnesses (§8.4), so a derived codec is the same wherever its type is used; so do a host
 *   value's type arguments, whose values its host's JSON holds, so a `Box<fn() -> Int>` crosses no
 *   more than an `Array<fn() -> Int>` does. A host handle crosses as its id, whatever it holds.
 * - A codec declared for a type is a witness found as any is: beside the type, or in the json
 *   module, which declares them for primitives, `Json` and the prelude's containers. Declaring
 *   either leaves nothing derived, so no type is written one way and read another.
 * - A derived codec exists when everything it holds meets the trait, judged within the search
 *   asking (resolution/conformance/), where a type whose codec is being decided counts as having
 *   it, as Sendable counts a recursive type: a type holding itself crosses, and what was found
 *   while that held is dropped when the type fails, so no answer depends on which was asked first.
 * - What has no codec says why, as a lack (types/type/conditions/shortfalls.ts `TraitLack`): an
 *   enum with a field named as the tag; a function; a handle. A type with nothing more to say lacks
 *   the codec itself, as conformance says.
 * - What the json module's field annotations mean is decided here: a field's key after its
 *   `@JsonName`, an `@JsonBigInt` field's own codecs, and what an `@JsonSkip` field reads back as,
 *   which annotations.ts also asks to tell where the annotation may stand.
 */

import {
  type CodecHelper,
  type CodecName,
  codecHelpers,
  derivedCodecs,
  textCodecs,
  writeThrough,
} from '../../../../foundation/language/well-known/codecs.ts';
import { type Handlers, handlerOf } from '../../../../foundation/structures/kind-table.ts';
import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { directFunction } from '../../../binder/function-names.ts';
import { writtenFieldGroupOf } from '../../../syntax/declarations/field-defaults.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import { hostSite, searchSite, type UseSite } from '../../contexts/use-site.ts';
import { callWithTypes } from '../../resolution/applying/silent-choice.ts';
import { declaresWitness } from '../../resolution/conformance/witnesses/declared-witness.ts';
import { defaultWitness } from '../../resolution/conformance/witnesses/default-witness.ts';
import { witnessesFor } from '../../resolution/conformance/witnesses/root-goals.ts';
import {
  type FunctionCall,
  type ResolvedCall,
  witnessCallAt,
} from '../../surface/calls/resolved-call.ts';
import type { Known } from '../../surface/declared/checked-annotation.ts';
import { isHostType } from '../../surface/declared/host-externs.ts';
import {
  type CodecSearch,
  type DerivedCodec,
  type DerivedForm,
  type JsonCodecs,
  type JsonDirection,
  type JsonField,
  jsonTraits,
  type SkippedValue,
  variantTagKey,
} from '../../surface/declared/json-form.ts';
import { admitsNone } from '../../types/algebra/index.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { unaliased } from '../../types/parts/spellings.ts';
import { isTethered } from '../../types/properties/handles.ts';
import { typeText } from '../../types/text/type-text.ts';
import { wellKnownTraitBound } from '../../types/traits/trait-bounds/index.ts';
import { budgetReadingOf, mustHold } from '../../types/type/answers.ts';
import { unfolded } from '../../types/type/computed-types.ts';
import type { JsonFormless, TraitLack } from '../../types/type/conditions/shortfalls.ts';
import { declaresDefault } from '../../types/type/fields/field-defaults.ts';
import type {
  FieldMember,
  LiteralType,
  NominalType,
  StructValueType,
  Type,
  UnionType,
} from '../../types/type/index.ts';
import { baseOf } from '../../types/type/literals.ts';
import { mappedPartsOf, type Part, partMissing, partsOf } from './codec-parts.ts';

/** The two questions the unit asks of field annotations. */
interface FieldAnnotations {
  jsonNameOf: (field: FieldMember) => string;
  fieldHas: (field: FieldMember, name: Known) => boolean;
}

/** What the unit needs beside the checker: field annotations. */
interface JsonFormSeams {
  readonly checker: CheckerContext;
  readonly annotations: FieldAnnotations;
}

/**
 * A type's form, or nothing to derive its codecs from, which no derived codec is written from:
 * `reason` is what it lacks, when there is more to say than the codec itself.
 */
type FormOrNone =
  | DerivedForm
  | { readonly kind: 'none'; readonly reason: TraitLack | undefined }
  /**
   * A form an instantiation decides: a mapped struct type whose keys aren't known yet (§5.2),
   * which is an anonymous struct once they are, its codecs derived then (resolution/conformance/
   * `awaitsInstantiation`). Meanwhile it crosses where each field it may have does, so no codec
   * is ever written from it.
   */
  | { readonly kind: 'deferred'; readonly parts: readonly Part[] };

/** A type with no JSON form of its own, nor a reason to give for it. */
const formless = (): FormOrNone => ({ kind: 'none', reason: undefined });

/** A type with no JSON form, as no type of its kind `of` has one. */
function noForm(of: JsonFormless): FormOrNone {
  return { kind: 'none', reason: { kind: 'noJsonForm', of } };
}

export class JsonForms implements JsonCodecs {
  readonly #seams: JsonFormSeams;
  /**
   * Each type's form, by the spelled key of the type through no alias
   * (types/identity/type-keys/index.ts).
   */
  readonly #forms: EntryTable<CheckerNote, string, FormOrNone, Type>;

  constructor(seams: JsonFormSeams) {
    this.#seams = seams;
    this.#forms = seams.checker.entries.table({
      name: 'json forms',
      compute: (_key, type) => this.#form(type),
    });
  }

  formOf(type: Type): DerivedForm {
    return (
      this.derivedFormOf(type) ??
      unreachable(`${typeText(type)} has no JSON form, so no derived codec to write.`)
    );
  }

  derivedFormOf(type: Type): DerivedForm | undefined {
    const form = this.#formOf(type);
    return form.kind === 'none' || form.kind === 'deferred' ? undefined : form;
  }

  /** `type`'s form, kept by the spelling it is computed from: `type`'s, through no alias. */
  #formOf(type: Type): FormOrNone {
    const unspelled = unaliased(type);
    return this.#forms.get(this.#seams.checker.typeKeys.spelledKey(unspelled), unspelled);
  }

  derivedOf(type: Type, direction: JsonDirection, search: CodecSearch): DerivedCodec {
    const form = this.#formOf(type);
    if (form.kind === 'none') {
      return { kind: 'lacking', missing: form.reason };
    }
    const traitBound = wellKnownTraitBound(this.#seams.checker, jsonTraits[direction]);
    const parts = form.kind === 'deferred' ? form.parts : partsOf(form);
    const missing = search.enter(type, traitBound, () => partMissing(parts, traitBound, search));
    if (missing !== undefined) {
      return { kind: 'lacking', missing };
    }
    return { kind: 'derived', call: this.#jsonCall(derivedCodecs[direction], [type]) };
  }

  fieldsCall(type: NominalType, variant?: string): FunctionCall {
    const { declaration } = type.entity;
    if (declaration.kind !== 'StructDeclaration' && declaration.kind !== 'EnumDeclaration') {
      return unreachable('Only a struct or variant declares JSON field initializers.');
    }
    const entry = writtenFieldGroupOf(declaration, variant)?.defaults();
    return (
      (entry && callWithTypes(this.#seams.checker, [directFunction(entry)], type.arguments)) ??
      unreachable('A decoded row with an initializer has an instantiable fields entry.')
    );
  }

  skippedValueOf(field: FieldMember): SkippedValue | undefined {
    if (declaresDefault(field)) {
      return { kind: 'initializer' };
    }
    const call = defaultWitness(searchSite(this.#seams.checker), field.type);
    return call && { kind: 'witness', call };
  }

  codecOf(type: Type, direction: JsonDirection): ResolvedCall | undefined {
    const { checker } = this.#seams;
    if (checker.inputs.role('json') === undefined) {
      return undefined;
    }
    const site = hostSite(searchSite(checker));
    if (direction === 'write') {
      return this.#jsonCallAt(site, writeThrough, [type]);
    }
    const traitBound = wellKnownTraitBound(checker, jsonTraits[direction]);
    return witnessCallAt(witnessesFor(site, type, traitBound), 0);
  }

  crossesAsText(type: Type): boolean {
    const read = this.codecOf(type, 'read');
    if (read?.kind !== 'function') {
      return false;
    }
    const { checker } = this.#seams;
    const called = (checker.bodyOf(read.function)?.madeCalls() ?? []).flatMap(({ call }) =>
      call.kind === 'function' ? [call.function] : [],
    );
    const [only, ...others] = called;
    return (
      only !== undefined &&
      others.length === 0 &&
      checker.moduleOf(only) === checker.inputs.role('json') &&
      only.name.text === textCodecs.read
    );
  }

  callOf(name: CodecHelper, typeArguments: readonly Type[]): FunctionCall {
    return this.#jsonCall(name, typeArguments);
  }

  /** The JSON form of a type of each kind (`#form`). */
  readonly #formsByKind: Handlers<undefined, Type, [], FormOrNone> = {
    tuple: (_, type) => ({ kind: 'tuple', type }),
    anonymous: (_, type) => this.#record(type, type.fields),
    recursive: (_, type) => this.#form(unfolded(type)),
    nominal: (_, type) => this.#nominal(type),
    function: () => noForm('function'),
    any: () => noForm('any'),
    literal: (_, type) => ({
      kind: 'literals',
      type,
      groups: [{ base: baseOf(type), literals: [type] }],
    }),
    // Only an optional or a union of literals has a codec (§17.4).
    union: (_, type) => literalsForm(type) ?? noForm('union'),
    // A value of a meet has both types: it takes the form of the side that has one.
    meet: (_, type) => {
      const forms = type.parts.map((part) => this.#form(part));
      return forms.find((form) => form.kind !== 'none') ?? forms[0] ?? formless();
    },
    difference: (_, type) => ({ kind: 'difference', type }),
    primitive: formless,
    parameter: formless,
    variable: formless,
    associated: formless,
    field: formless,
    keys: formless,
    mapped: (_, type) => ({ kind: 'deferred', parts: mappedPartsOf(type) }),
    match: formless,
    error: formless,
  };

  #form(type: Type): FormOrNone {
    return handlerOf(this.#formsByKind, type)(undefined, type);
  }

  #nominal(type: NominalType): FormOrNone {
    if (this.#declaresCodecs(type)) {
      return { kind: 'none', reason: undefined };
    }
    const { declaration } = type.entity;
    switch (declaration.kind) {
      case 'StructDeclaration':
        return this.#record(type, this.#seams.checker.fieldsOf(type) ?? []);
      case 'EnumDeclaration':
        return this.#enum(type);
      case 'SharedStructDeclaration':
      case 'ExternStructDeclaration':
        return this.#opaque(type);
      default: {
        const unhandled: never = declaration;
        return unhandled;
      }
    }
  }

  /**
   * A type whose values aren't fields a form could follow (§17.2, §5.4): a host type is its host's
   * JSON when it is a value or a `sendable` handle, or kept in a resource when a `dispose` makes
   * its handle disposable (§16); any other handle has none, nor has a std module's extern type that
   * declares no codecs.
   */
  #opaque(type: NominalType): FormOrNone {
    const { checker } = this.#seams;
    const isHost = isHostType(checker, type);
    const crosses =
      !isTethered(type.entity.declaration) || checker.disposalOf(type).kind === 'function';
    if (isHost && crosses) {
      return { kind: 'host', type };
    }
    // A handle's values, a std one's such as a slot's or a shared struct's alike, have an
    // identity of their own (§7.2, §5.4).
    return noForm(isHost ? 'host' : 'handle');
  }

  /** Whether a codec either way is declared for `type`. */
  #declaresCodecs(type: NominalType): boolean {
    const { checker } = this.#seams;
    return Object.values(jsonTraits).some((trait) =>
      declaresWitness(checker, type, wellKnownTraitBound(checker, trait)),
    );
  }

  #record(type: StructValueType, fields: readonly FieldMember[]): FormOrNone {
    return {
      kind: 'record',
      type,
      fields: fields.map((field) => this.#field(field)),
    };
  }

  #enum(type: NominalType): FormOrNone {
    const variants = (this.#seams.checker.variantsOf(type) ?? []).map((variant) => ({
      name: variant.name,
      fields: variant.fields.map((field) => this.#field(field)),
    }));
    const colliding = variants.find((variant) =>
      variant.fields.some((field) => field.key === variantTagKey),
    );
    return colliding === undefined
      ? { kind: 'enum', type, variants }
      : {
          kind: 'none',
          reason: { kind: 'tagTaken', tag: variantTagKey, field: colliding.name },
        };
  }

  #field(field: FieldMember): JsonField {
    const { annotations } = this.#seams;
    const { name, type } = field;
    const key = annotations.jsonNameOf(field);
    if (annotations.fieldHas(field, 'jsonSkip')) {
      const missing = this.skippedValueOf(field);
      if (missing !== undefined) {
        return { kind: 'skipped', name, type, key, missing };
      }
    }
    return {
      kind: 'key',
      name,
      type,
      key,
      missing: { kind: declaresDefault(field) ? 'initializer' : this.#missing(type) },
      codec: annotations.fieldHas(field, 'jsonBigInt')
        ? {
            kind: 'bigInt',
            write: this.callOf(codecHelpers.encodeBigInt, []),
            read: this.callOf(codecHelpers.decodeBigInt, []),
          }
        : undefined,
    };
  }

  #missing(type: Type): 'none' | 'required' {
    const rules = this.#seams.checker.typeRules;
    return mustHold(admitsNone(type, rules), budgetReadingOf(rules)) ? 'none' : 'required';
  }

  /**
   * The call to the json module's function `name` with `typeArguments`, made in the json module;
   * a derived codec or a helper always applies, so failing is a bug in the toolchain.
   */
  #jsonCall(name: CodecName, typeArguments: readonly Type[]): FunctionCall {
    return (
      this.#jsonCallAt(searchSite(this.#seams.checker), name, typeArguments) ??
      unreachable(`The json module's '${name}' doesn't take the types it was given.`)
    );
  }

  /** The call to the json module's `name` with `typeArguments`, met at `site`; undefined if not. */
  #jsonCallAt(
    site: UseSite,
    name: CodecName,
    typeArguments: readonly Type[],
  ): FunctionCall | undefined {
    const { checker } = this.#seams;
    const candidates = checker.languageFunctions('json', name).map(directFunction);
    return callWithTypes(checker, candidates, typeArguments, site);
  }
}

/** The form of `union` when its members are literals, grouped by base; undefined otherwise. */
function literalsForm(union: UnionType): DerivedForm | undefined {
  const literals = union.members.filter((member) => member.kind === 'literal');
  if (literals.length < union.members.length) {
    return undefined;
  }
  const groups: { base: Type; literals: LiteralType[] }[] = [];
  for (const literal of literals) {
    const base = baseOf(literal);
    const group = groups.find((each) => sameNormalForm(each.base, base));
    if (group === undefined) {
      groups.push({ base, literals: [literal] });
    } else {
      group.literals.push(literal);
    }
  }
  return { kind: 'literals', type: union, groups };
}

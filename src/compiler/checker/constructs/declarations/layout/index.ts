/**
 * The layout of declared types (§5.2, §5.3, §5.4): a struct's fields, an enum's variants and the
 * value behind a shared struct. An anonymous struct carries its own fields (types/type/index.ts),
 * so its layout is read off the type.
 *
 * A shared struct's fields are its value's, behind the handle that is the struct's value: they are
 * no fields of the struct type itself, so `x.f` and patterns never see them, and `*x` reads them as
 * the anonymous struct of those fields (§5.4), the same type as any anonymous struct of them.
 *
 * - As declared (`declaredFieldsOf`): field types resolved in the declaring module, in declaration
 *   order, which only evaluation follows: a literal's sources and the defaults, each seeing the
 *   fields before it. Each field is typed alone: a written type needs no default checked, so a
 *   default reading a field by name (`fieldNamed`) reaches that field only, and closes no cycle
 *   through the others. A field that would make the type's instantiation endless reads as the error
 *   type (constructs/declarations/expansion/types.ts), cut as a layout is read, never inside its
 *   entry: the cut's walk may check a default reading this layout, which then finds it closed.
 * - As laid out (`fieldsOf`): in name order, as every struct's fields are, nominal or anonymous
 *   struct (§5.2 "Field order", `inFieldOrder`), so positions, the Definition's entry, patterns,
 *   codecs and a struct's conversion into its anonymous struct all follow one order.
 * - As instantiated: substituted for a nominal type's arguments, derived on demand from the
 *   declared layout and never stored per instantiation (types/type/index.ts).
 *
 * ProgramChecker composes this unit and answers the layout queries through it.
 */

import { compareOrdered } from '../../../../../foundation/language/values/order.ts';
import { mappedItems, sameItems } from '../../../../../foundation/structures/equality.ts';
import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import { memo } from '../../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import {
  type FieldedDeclaration,
  writtenFieldGroups,
} from '../../../../syntax/declarations/field-defaults.ts';
import type { DeclaredField, DeclaringField } from '../../../../syntax/declarations/fields.ts';
import { validFields } from '../../../../syntax/declarations/fields.ts';
import type { DeclaredStruct } from '../../../../syntax/declarations/structs.ts';
import type { EnumDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import type { Invalid } from '../../../../syntax/tree/node.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import {
  type LaidOutField,
  mapVariantFields,
  type OpenSpread,
  type VariantMember,
  variantMember,
} from '../../../surface/declared/checked-layout.ts';
import { sameNormalFormSpelled } from '../../../types/parts/spellings.ts';
import {
  noSubstitution,
  type Substitution,
  substitute,
} from '../../../types/parts/substitution.ts';
import { substitutionFor } from '../../../types/parts/substitution-building.ts';
import { isOpenStruct } from '../../../types/traits/fields/struct-keys.ts';
import {
  anonymousStructType,
  structuralField,
} from '../../../types/type/fields/anonymous-structs.ts';
import { inFieldOrder } from '../../../types/type/fields/field-order.ts';
import { withFieldType } from '../../../types/type/fields/field-projections.ts';
import type {
  AnonymousStructType,
  FieldMember,
  NominalType,
  Type,
} from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { unfolded } from '../../../types/type/recursive-types.ts';
import { declaredField, defaultParameterOf } from '../../../types/written/keys/declared-fields.ts';
import { TypeExpansion } from '../expansion/types.ts';
import { fieldNamesOfDeclaration, namedFieldsOf, positioned } from './named-fields.ts';
import { openSpread, spreadOf } from './spreads.ts';

/** Whether two fields are named, typed and declared alike. */
function sameField(first: FieldMember, second: FieldMember): boolean {
  return (
    first.name === second.name &&
    sameNormalFormSpelled(first.type, second.type) &&
    (first.declared === second.declared ||
      (first.declared !== undefined &&
        second.declared !== undefined &&
        first.declared.node === second.declared.node &&
        first.declared.module === second.declared.module &&
        sameNormalFormSpelled(first.declared.type, second.declared.type)))
  );
}

/** Whether two lists of fields name, type and declare their fields alike, in order. */
const sameFields = sameItems<FieldMember>(sameField);

export class Layouts {
  readonly #checker: CheckerContext;
  readonly #fields: EntryTable<CheckerNote, DeclaredStruct, readonly FieldMember[]>;
  readonly #variants: EntryTable<CheckerNote, EnumDeclaration, readonly VariantMember[]>;
  /**
   * Each field typed alone, before the expansion rule may cut it: a written type resolved, or the
   * type its default gives. Reached again while its default is checked, it reads as the error
   * type; the cycle is reported at the defaults (functions/parameters.ts).
   */
  readonly #typed: EntryTable<CheckerNote, DeclaredField, FieldMember, FieldedDeclaration>;
  readonly #expansion: TypeExpansion;
  /** Each struct's typed fields in name order, keyed by the declared list they reorder. */
  readonly #laidOut = new WeakMap<readonly FieldMember[], readonly FieldMember[]>();

  constructor(checker: CheckerContext) {
    this.#checker = checker;
    // A layout reached again while its fields' defaults are checked, as when a default builds the
    // struct it belongs to, stands for its fields with those its defaults type read as the error
    // type; the cycle is reported at the defaults (functions/parameters.ts).
    this.#fields = checker.entries.table({
      name: 'declared fields',
      compute: (declaration) => this.#typedFields(declaration, declaration.fields, 'typed'),
      equal: sameFields,
      cyclic: {
        standIn: (declaration) => this.#typedFields(declaration, declaration.fields, 'standing'),
      },
    });
    this.#variants = checker.entries.table({
      name: 'declared variants',
      compute: (declaration) => this.#variantsOf(declaration, 'typed'),
      equal: sameItems(
        (first, second) =>
          first.name === second.name && sameFields(first.declared, second.declared),
      ),
      cyclic: { standIn: (declaration) => this.#variantsOf(declaration, 'standing') },
    });
    this.#typed = checker.entries.table({
      name: 'declared field',
      compute: (field, declaration) => this.#typedAlone(declaration, field, 'typed'),
      equal: sameField,
      cyclic: { standIn: (field, declaration) => this.#typedAlone(declaration, field, 'standing') },
    });
    this.#expansion = new TypeExpansion(checker, this.#typed);
  }

  /**
   * The fields of a struct type, nominal or anonymous, in name order, substituted for its type
   * arguments; undefined for another type, a shared struct included.
   */
  fieldsOf(type: Type): readonly FieldMember[] | undefined {
    if (type.kind === 'anonymous') {
      return type.fields;
    }
    if (type.kind === 'recursive') {
      return this.fieldsOf(unfolded(type));
    }
    if (type.kind !== 'nominal') {
      return undefined;
    }
    const { declaration } = type.entity;
    if (declaration.kind !== 'StructDeclaration') {
      return undefined;
    }
    const typed = this.#fields.get(declaration);
    // Both lists are the declaration's `validFields` in declaration order, so `declared` indexes
    // the typed one too.
    const laidOut = memo(this.#laidOut, typed, () =>
      namedFieldsOf(declaration).map(
        ({ declared }) => typed[declared] ?? unreachable('A struct types each field it declares.'),
      ),
    );
    const own = this.#instantiated(declaration, laidOut, substitutionOf(type));
    const spread = spreadOf(this.#checker, type);
    if (spread === undefined) {
      return own;
    }
    const spreadFields = this.fieldsOf(spread);
    return spreadFields && inFieldOrder([...own, ...spreadFields]);
  }

  /**
   * A struct type whose spread isn't known yet (spreads.ts): its own fields and its row, whose
   * fields are read by name; undefined for any other type, whose fields `fieldsOf` lists.
   */
  openSpreadOf(type: Type): OpenSpread | undefined {
    if (type.kind !== 'nominal' || type.entity.declaration.kind !== 'StructDeclaration') {
      return undefined;
    }
    const { declaration } = type.entity;
    const spread = spreadOf(this.#checker, type);
    if (spread === undefined || !isOpenStruct(this, type)) {
      return undefined;
    }
    const own = namedFieldsOf(declaration).map(({ field }) =>
      this.#member(declaration, this.#typed.get(field, declaration), substitutionOf(type)),
    );
    return openSpread(this.#checker, { own, spread, declaration });
  }

  /**
   * The field `name` of a struct type, as `fieldsOf` gives it, and its position. Only that field is
   * typed, so a default reading a field whose type is written, or typed already, reaches no other.
   */
  fieldNamed(type: Type, name: string): LaidOutField | undefined {
    if (type.kind === 'recursive') {
      return this.fieldNamed(unfolded(type), name);
    }
    if (type.kind === 'anonymous') {
      return positioned(type.fields, name, (field) => this.#readBehind(type, field));
    }
    if (type.kind !== 'nominal' || type.entity.declaration.kind !== 'StructDeclaration') {
      return undefined;
    }
    const { declaration } = type.entity;
    const spread = spreadOf(this.#checker, type);
    if (spread === undefined) {
      return positioned(namedFieldsOf(declaration), name, ({ field }) =>
        this.#member(declaration, this.#typed.get(field, declaration), substitutionOf(type)),
      );
    }
    // A spread's fields sit among the struct's own in name order, so a field's position is its
    // place among both; an own field is still typed alone.
    const index = this.fieldNamesOf(type)?.indexOf(name) ?? -1;
    const own = namedFieldsOf(declaration).find((each) => each.name === name);
    const member =
      own === undefined
        ? this.fieldNamed(spread, name)?.member
        : this.#member(declaration, this.#typed.get(own.field, declaration), substitutionOf(type));
    return index < 0 || member === undefined ? undefined : { member, index };
  }

  /**
   * The names of the fields of a struct type, nominal or anonymous, in the order `fieldsOf` lays
   * them out, none typed: a pattern places its fields by them while a default of the struct is
   * still being typed. Undefined for another type, a shared struct included.
   */
  fieldNamesOf(type: Type): readonly string[] | undefined {
    if (type.kind === 'anonymous') {
      return type.fields.map((field) => field.name);
    }
    if (type.kind === 'recursive') {
      return this.fieldNamesOf(unfolded(type));
    }
    if (type.kind !== 'nominal' || type.entity.declaration.kind !== 'StructDeclaration') {
      return undefined;
    }
    const own = fieldNamesOfDeclaration(type.entity.declaration);
    const spread = spreadOf(this.#checker, type);
    if (spread === undefined) {
      return own;
    }
    const spreadNames = this.fieldNamesOf(spread);
    return spreadNames && [...own, ...spreadNames].toSorted(compareOrdered);
  }

  /**
   * The value behind a shared struct, `*x`, substituted for its type arguments; undefined for
   * another type.
   */
  sharedValueOf(type: Type): AnonymousStructType | undefined {
    if (type.kind !== 'nominal') {
      return undefined;
    }
    const { declaration } = type.entity;
    if (declaration.kind !== 'SharedStructDeclaration') {
      return undefined;
    }
    const fields = this.#instantiated(
      declaration,
      this.#fields.get(declaration),
      substitutionOf(type),
    );
    return anonymousStructType(declaration, fields);
  }

  /**
   * The value behind the shared struct `handle` as an `x->` link reads it: `sharedValueOf`'s, but
   * while a default of the struct is typing its field, every field typed by its default stands
   * (`#typedAlone`'s stand-in), typing none of them: a link reads one field at a time, through that
   * field's own entry (`#readBehind`), so `g = fn(a: A) -> Int: a->f(a)` types `f` alone and a
   * default reading its own field is the cycle it is (§5.2, D33). Only that typing pass, whose
   * records are dropped but for the type and diagnostics, holds the value so; the defaults checked
   * again for lowering, every field typed by then, read `sharedValueOf`'s.
   * Rejected: a value whose field reads are lazy (`fieldBehind` per link step): the link's
   * Dereference node records the value, which a call through `x->f(…)` reads as a whole.
   */
  linkedValueOf(handle: Type): AnonymousStructType | undefined {
    if (handle.kind !== 'nominal' || handle.entity.declaration.kind !== 'SharedStructDeclaration') {
      return undefined;
    }
    const { declaration } = handle.entity;
    const fields = validFields(declaration.fields);
    if (!fields.some((field) => this.#typingByDefault(declaration, field))) {
      return this.sharedValueOf(handle);
    }
    const standing = fields.map((field) =>
      isTypedByDefault(field)
        ? this.#typedAlone(declaration, field, 'standing')
        : this.#typed.get(field, declaration),
    );
    return anonymousStructType(
      declaration,
      this.#instantiated(declaration, standing, substitutionOf(handle)),
    );
  }

  /**
   * The anonymous struct a value of `type`, a nominal struct, converts into (§5.2): its fields,
   * substituted for its type arguments, as an anonymous struct written at its declaration;
   * undefined for another type, or a struct with an annotated field, whose anonymous struct would
   * drop what the annotation says.
   */
  nominalAsAnonymousStruct(
    type: Type,
    include?: (field: FieldMember) => boolean,
  ): AnonymousStructType | undefined {
    if (type.kind !== 'nominal' || type.entity.declaration.kind !== 'StructDeclaration') {
      return undefined;
    }
    const fields = this.fieldsOf(type);
    if (fields === undefined) {
      return undefined;
    }
    const annotated = fields.some((field) => (field.declared?.node.annotations?.length ?? 0) > 0);
    return annotated
      ? undefined
      : anonymousStructType(
          type.entity.declaration,
          include === undefined ? fields : fields.filter(include),
        );
  }

  /**
   * The variants of an enum type, substituted for its type arguments; undefined for another type.
   */
  variantsOf(type: NominalType): readonly VariantMember[] | undefined {
    const { declaration } = type.entity;
    if (declaration.kind !== 'EnumDeclaration') {
      return undefined;
    }
    return this.declaredVariantsOf(declaration, substitutionOf(type));
  }

  /** A struct's fields as declared, in declaration order, the order evaluation follows. */
  declaredFieldsOf(declaration: DeclaredStruct): readonly FieldMember[] {
    return this.#instantiated(declaration, this.#fields.get(declaration), noSubstitution);
  }

  declaredVariantsOf(
    declaration: EnumDeclaration,
    substitution = noSubstitution,
  ): readonly VariantMember[] {
    return mappedItems(this.#variants.get(declaration), (row) =>
      mapVariantFields(row, (fields) => this.#instantiated(declaration, fields, substitution)),
    );
  }

  /** `declaration`'s variants, each with its fields, as `#typedFields` types them. */
  #variantsOf(declaration: EnumDeclaration, typing: Typing): readonly VariantMember[] {
    return writtenFieldGroups(declaration).map((row) =>
      variantMember(row.name, this.#typedFields(declaration, row.fields, typing)),
    );
  }

  /**
   * `fields` of `declaration`, as declared, each typed alone. Standing for a layout reached again,
   * a field its default types reads as an error, so no default is checked.
   */
  #typedFields(
    declaration: FieldedDeclaration,
    fields: readonly (DeclaredField | Invalid)[],
    typing: Typing,
  ): readonly FieldMember[] {
    return validFields(fields).map((field) =>
      typing === 'standing' && field.type === undefined
        ? this.#typedAlone(declaration, field, typing)
        : this.#typed.get(field, declaration),
    );
  }

  /** `fields` of `declaration`, projected after the expansion cut and argument substitution. */
  #instantiated(
    declaration: FieldedDeclaration,
    fields: readonly FieldMember[],
    substitution: Substitution,
  ): readonly FieldMember[] {
    return mappedItems(fields, (member) => this.#member(declaration, member, substitution));
  }

  /** Expansion is cut on read, after the per-field and declaration entries have closed. */
  #member(
    declaration: FieldedDeclaration,
    member: FieldMember,
    substitution: Substitution,
  ): FieldMember {
    const field = member.declared?.node;
    return withFieldType(
      member,
      field !== undefined && this.isEndlessField(declaration, field)
        ? errorType
        : substitute(member.type, substitution, this.#checker.typeRules),
    );
  }

  /** Whether `field` of `declaration` makes its instantiations endless, cut where it is read. */
  isEndlessField(declaration: FieldedDeclaration, field: DeclaringField): boolean {
    return this.#expansion.isEndless(declaration, field);
  }

  /**
   * `field` of `declaration`, typed as declared, before the expansion rule may cut it; standing, a
   * field its default types reads as an error.
   */
  #typedAlone(declaration: FieldedDeclaration, field: DeclaredField, typing: Typing): FieldMember {
    const { row, index } = groupOf(declaration, field);
    return declaredField(
      this.#checker,
      this.#checker.moduleOf(declaration),
      { field, index },
      { defaults: typing === 'typed' ? row.defaults() : undefined },
    );
  }

  /**
   * `member` of `value`, an anonymous struct, as a read of it gives it: a field typed by its default
   * of the value behind a shared struct read through its own entry, as it stands in
   * `linkedValueOf`'s value; a default reading its own field so is the cycle it is.
   */
  #readBehind(value: AnonymousStructType, member: FieldMember): FieldMember {
    const { origin } = value;
    const field = member.declared?.node;
    return origin.kind === 'SharedStructDeclaration' &&
      field?.kind === 'DeclaredField' &&
      isTypedByDefault(field)
      ? structuralField(this.#typed.get(field, origin))
      : member;
  }

  /** Whether `field` of `declaration` is being typed now by its default, its type written nowhere. */
  #typingByDefault(declaration: FieldedDeclaration, field: DeclaredField): boolean {
    if (!isTypedByDefault(field)) {
      return false;
    }
    const { row, index } = groupOf(declaration, field);
    const parameter = defaultParameterOf(row.defaults(), index);
    return parameter !== undefined && this.#checker.typingDefaultOf(parameter);
  }
}

/**
 * How a layout types its fields: as declared, or standing for a layout reached again while its
 * defaults are checked.
 */
type Typing = 'typed' | 'standing';

/** Whether `field` takes its type from its default, writing none. */
function isTypedByDefault(field: DeclaredField): boolean {
  return field.type === undefined;
}

/** The written field group of `declaration` holding `field`, and `field`'s index in it. */
function groupOf(declaration: FieldedDeclaration, field: DeclaredField) {
  const row =
    writtenFieldGroups(declaration).find((each) => each.fields.includes(field)) ??
    unreachable('A declared field belongs to a written field group.');
  return { row, index: row.fields.indexOf(field) };
}

/** The type arguments of `type`, by the type parameters of its declaration. */
function substitutionOf(type: NominalType): Substitution {
  return substitutionFor(type.entity.declaration.typeParameters, type.arguments);
}

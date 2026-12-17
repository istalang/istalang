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

import { mappedItems, sameItems } from '../../../../../foundation/structures/equality.ts';
import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import { memo } from '../../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import {
  type FieldedDeclaration,
  writtenFieldGroupOf,
  writtenFieldGroups,
} from '../../../../syntax/declarations/field-defaults.ts';
import type { DeclaredField, DeclaringField } from '../../../../syntax/declarations/fields.ts';
import { validFields } from '../../../../syntax/declarations/fields.ts';
import type { DeclaredStruct } from '../../../../syntax/declarations/structs.ts';
import type { EnumDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import type { Invalid } from '../../../../syntax/tree/node.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import type { LaidOutField, VariantMember } from '../../../surface/declared/checked-layout.ts';
import { sameNormalFormSpelled } from '../../../types/parts/spellings.ts';
import {
  noSubstitution,
  type Substitution,
  substitute,
  substitutionFor,
} from '../../../types/parts/substitution.ts';
import { unfolded } from '../../../types/type/computed-types.ts';
import { inFieldOrder } from '../../../types/type/fields/field-order.ts';
import { mapRowFields, withFieldType } from '../../../types/type/fields/field-projections.ts';
import {
  type AnonymousStructType,
  anonymousStructType,
  type FieldMember,
  type NominalType,
  structuralField,
  type Type,
} from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { declaredField } from '../../../types/written/keys/declared-fields.ts';
import { TypeExpansion } from '../expansion/types.ts';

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

/** A struct's field as written, and its position in declaration order. */
interface NamedField {
  readonly name: string;
  readonly field: DeclaredField;
  readonly declared: number;
}

const namedFields = new WeakMap<DeclaredStruct, readonly NamedField[]>();

/**
 * A struct's fields in name order, the one order its layout follows, fixed by syntax even while a
 * field default is being checked.
 */
function namedFieldsOf(declaration: DeclaredStruct): readonly NamedField[] {
  return memo(namedFields, declaration, () =>
    inFieldOrder(
      writtenFieldGroupOf(declaration).fields.map((field, declared) => ({
        name: field.name.text,
        field,
        declared,
      })),
    ),
  );
}

const fieldNames = new WeakMap<DeclaredStruct, readonly string[]>();

/** A struct's field names in name order (`namedFieldsOf`). */
function fieldNamesOfDeclaration(declaration: DeclaredStruct): readonly string[] {
  return memo(fieldNames, declaration, () => namedFieldsOf(declaration).map(({ name }) => name));
}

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
        (first, second) => first.name === second.name && sameFields(first.fields, second.fields),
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
    return this.#instantiated(declaration, laidOut, substitutionOf(type));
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
      return positioned(type.fields, name, (field) => field);
    }
    if (type.kind !== 'nominal' || type.entity.declaration.kind !== 'StructDeclaration') {
      return undefined;
    }
    const { declaration } = type.entity;
    return positioned(namedFieldsOf(declaration), name, ({ field }) =>
      this.#member(declaration, this.#typed.get(field, declaration), substitutionOf(type)),
    );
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
    return type.kind === 'nominal' && type.entity.declaration.kind === 'StructDeclaration'
      ? fieldNamesOfDeclaration(type.entity.declaration)
      : undefined;
  }

  /**
   * The field `name` of the value behind the shared struct `handle`, `(*x).name`, as `sharedValueOf`
   * lays it out, and its position. Only that field is typed, as `fieldNamed` reads a struct's, so
   * `x->f` in a default of `x`'s struct reaches no field but `f`.
   */
  fieldBehind(handle: Type, name: string): LaidOutField | undefined {
    if (handle.kind !== 'nominal' || handle.entity.declaration.kind !== 'SharedStructDeclaration') {
      return undefined;
    }
    const { declaration } = handle.entity;
    return positioned(namedFieldsOf(declaration), name, ({ field }) =>
      structuralField(
        this.#member(declaration, this.#typed.get(field, declaration), substitutionOf(handle)),
      ),
    );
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
    const fields = this.fieldsOf(type) ?? [];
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
      mapRowFields(row, (fields) => this.#instantiated(declaration, fields, substitution)),
    );
  }

  /** `declaration`'s variants, each with its fields, as `#typedFields` types them. */
  #variantsOf(declaration: EnumDeclaration, typing: Typing): readonly VariantMember[] {
    return writtenFieldGroups(declaration).map((row) => ({
      name: row.name,
      fields: this.#typedFields(declaration, row.fields, typing),
    }));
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
    const row =
      writtenFieldGroups(declaration).find((each) => each.fields.includes(field)) ??
      unreachable('A declared field belongs to a written field group.');
    return declaredField(
      this.#checker,
      this.#checker.moduleOf(declaration),
      { field, index: row.fields.indexOf(field) },
      { defaults: typing === 'typed' ? row.defaults() : undefined },
    );
  }
}

/**
 * How a layout types its fields: as declared, or standing for a layout reached again while its
 * defaults are checked.
 */
type Typing = 'typed' | 'standing';

/** The member `name` names among `named`, in field order, made by `member`, and its position. */
function positioned<Named extends { readonly name: string }>(
  named: readonly Named[],
  name: string,
  member: (found: Named) => FieldMember,
): LaidOutField | undefined {
  const index = named.findIndex((each) => each.name === name);
  const found = named[index];
  return found === undefined ? undefined : { member: member(found), index };
}

/** The type arguments of `type`, by the type parameters of its declaration. */
function substitutionOf(type: NominalType): Substitution {
  return substitutionFor(type.entity.declaration.typeParameters, type.arguments);
}

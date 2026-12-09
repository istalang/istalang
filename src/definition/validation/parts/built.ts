/**
 * A value built in one instance (index.ts `perInstance`): of the type its register names, or its
 * slot's item where the entry is shared, held as its register's type is, and of that type's parts.
 */

import type { InstructionOf } from '../../instructions/instruction.ts';
import type { Register } from '../../operands.ts';
import type { SlotRead } from '../../tables/dictionaries.ts';
import { type Building, builtTypeOf } from '../../tables/functions.ts';
import type { Placement } from '../../tables/placement.ts';
import { representationOf, sameRepresentation } from '../../tables/type-facts.ts';
import type { TypeDefinition, TypeReference } from '../../tables/types.ts';
import { counted, type PartScope, partAt, type Reached, type SlotReader } from './scope.ts';

/**
 * The type `building` builds in one instance: its register's, or the type its slot's item names,
 * held as the register's type is; undefined where the register or the item is missing or of
 * another kind, which index.ts and references.ts report.
 */
export function builtType(
  scope: PartScope,
  building: Building,
  slots: SlotReader,
): Reached | undefined {
  const held = scope.entry.registers[building.dst]?.type;
  const built = builtTypeOf(scope.entry, building);
  if (held === undefined || built === undefined || typeof built === 'number') {
    return held === undefined ? undefined : { type: held };
  }
  const item = slots(built);
  if (item?.kind !== 'type' || scope.types[item.type] === undefined) {
    return undefined;
  }
  const type: TypeReference = { kind: 'named', type: item.type };
  return sameRepresentation(
    representationOf(scope.types, type),
    representationOf(scope.types, held),
  )
    ? { type }
    : {
        issue: `it builds ${scope.types[item.type]?.name ?? ''} in register ${String(building.dst)}, held unlike its type.`,
      };
}

/** The variant `variant` names in one instance; undefined where its slot's item is missing. */
function variantOf(variant: number | SlotRead, slots: SlotReader): number | undefined {
  if (typeof variant === 'number') {
    return variant;
  }
  const item = slots(variant);
  return item?.kind === 'variant' ? item.variant : undefined;
}

/**
 * The entry of kind `kind` that `built` names, code building `what` in `dst`; nothing where the
 * type is unknown or outside its table, which index.ts and references.ts report.
 */
function builtEntry<Kind extends 'struct' | 'enum'>(
  scope: PartScope,
  built: Reached | undefined,
  { dst, kind, what }: { readonly dst: Register; readonly kind: Kind; readonly what: string },
):
  | { readonly entry: Extract<TypeDefinition, { readonly kind: Kind }> }
  | { readonly issue: string }
  | undefined {
  if (built === undefined || 'issue' in built) {
    return built;
  }
  const { type } = built;
  const entry = type.kind === 'named' ? scope.types[type.type] : undefined;
  if (type.kind === 'named' && entry === undefined) {
    return undefined;
  }
  return entry?.kind === kind
    ? { entry: entry as Extract<TypeDefinition, { readonly kind: Kind }> }
    : { issue: `it builds ${what} in register ${String(dst)}, of no ${kind}.` };
}

export function builtStruct(
  scope: PartScope,
  i: InstructionOf<'struct'>,
  slots: SlotReader,
): Reached | undefined {
  const built = builtEntry(scope, builtType(scope, i, slots), {
    dst: i.dst,
    kind: 'struct',
    what: 'a struct',
  });
  if (built === undefined || 'issue' in built) {
    return built;
  }
  const { entry } = built;
  return counted(
    `its ${String(i.fields.length)} fields`,
    i.fields.length,
    entry.fields.length,
    entry.name,
  );
}

/** A variant built in one instance: of an enum, and of its variant's fields. */
export function builtVariant(
  scope: PartScope,
  i: InstructionOf<'variant'>,
  slots: SlotReader,
): Reached | undefined {
  const built = builtEntry(scope, builtType(scope, i, slots), {
    dst: i.dst,
    kind: 'enum',
    what: 'a variant',
  });
  if (built === undefined || 'issue' in built) {
    return built;
  }
  const variant = variantOf(i.variant, slots);
  if (variant === undefined) {
    return undefined;
  }
  const { entry } = built;
  const declared = partAt('variant', variant, entry.variants, entry.name);
  if ('issue' in declared) {
    return declared;
  }
  const { name, fields } = declared.part;
  return counted(
    `its ${String(i.fields.length)} fields`,
    i.fields.length,
    fields.length,
    `${entry.name}.${name}`,
  );
}

/**
 * A value put into a union in one instance: nothing built where it goes in as it stands; else a
 * variant of an enum, the one field of a member's, or each a union's variant becomes among them.
 */
export function builtIntoUnion(
  scope: PartScope,
  i: InstructionOf<'intoUnion'>,
  slots: SlotReader,
): Reached | undefined {
  const placement = placementOf(i.placement, slots);
  if (placement === undefined || placement.kind === 'itself') {
    return undefined;
  }
  const built = builtEntry(scope, builtType(scope, i, slots), {
    dst: i.dst,
    kind: 'enum',
    what: 'a union',
  });
  if (built === undefined || 'issue' in built) {
    return built;
  }
  const { entry } = built;
  if (placement.kind === 'member') {
    const declared = partAt('variant', placement.variant, entry.variants, entry.name);
    return 'issue' in declared
      ? declared
      : counted(
          'its 1 fields',
          1,
          declared.part.fields.length,
          `${entry.name}.${declared.part.name}`,
        );
  }
  for (const variant of placement.variants) {
    const into = typeof variant === 'object' ? variant?.literalIn : variant;
    const declared =
      into === undefined ? undefined : partAt('variant', into, entry.variants, entry.name);
    if (declared !== undefined && 'issue' in declared) {
      return declared;
    }
  }
  return undefined;
}

/** The placement `placement` names in one instance; undefined where its slot's item is missing. */
function placementOf(
  placement: InstructionOf<'intoUnion'>['placement'],
  slots: SlotReader,
): Placement | undefined {
  if (placement.kind !== 'slot') {
    return placement;
  }
  const item = slots(placement);
  return item?.kind === 'placement' ? item.placement : undefined;
}

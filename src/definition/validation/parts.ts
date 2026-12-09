/**
 * Where code steps into a value's parts, each index lands among the parts its type has: a tuple's
 * elements, a struct's fields, an enum's variants and a variant's fields, read, built, switched on
 * or followed along a place's path. Operands' own indices are index.ts's.
 *
 * - The type stepped into is the register's (../tables/functions.ts): every register is typed, so
 *   a part's index is checked against the code alone.
 * - A shared entry's register holds one member's type, which only its representation holds for
 *   the others (definition.md, "Dictionaries"): a value built from a slot is checked once per
 *   dictionary, as the type its item names, held as its register's type is.
 * - A recursive alias unfolds in one step to the tuple or function it names (its schema allows
 *   no other); nothing else changes a type's parts.
 */

import { type Handlers, handlerOf } from '../../foundation/structures/kind-table.ts';
import type { Instruction, InstructionOf } from '../instructions/instruction.ts';
import type { Place, PlaceStep } from '../instructions/places.ts';
import type { Register } from '../operands.ts';
import type { DictionaryItem, SlotRead } from '../tables/dictionaries.ts';
import { type Building, builtTypeOf, type CodeFunction } from '../tables/functions.ts';
import { representationOf, sameRepresentation } from '../tables/type-facts.ts';
import type { Field, TypeDefinition, TypeReference } from '../tables/types.ts';
import { outsideIssue } from './references.ts';

/** What the parts' checks read: the entry's registers, the type table and the entry's dictionaries. */
export interface PartScope {
  readonly entry: CodeFunction;
  readonly types: readonly TypeDefinition[];
  /** The items of each dictionary of the entry; none for an entry that isn't shared. */
  readonly dictionaries: readonly (readonly DictionaryItem[])[];
}

/** A type reached, or why it isn't. */
type Reached = { readonly type: TypeReference } | { readonly issue: string };

/** Every issue of `entry`'s instructions with a part, each naming where through `at`. */
export function partIssues(
  scope: PartScope,
  at: (pc: number, instruction: Instruction) => string,
): readonly string[] {
  const { entry } = scope;
  return entry.instructions.flatMap((instruction, pc) =>
    issuesOf(handlerOf(partSteps, instruction)(scope, instruction)).map(
      (issue) => `${at(pc, instruction)}: ${issue}`,
    ),
  );
}

/** An instruction stepping into no part. */
const noPart = (): undefined => undefined;

/** What each instruction steps into, checked; exhaustive, so a new kind says whether it does. */
const partSteps: Handlers<PartScope, Instruction, [], Reached | undefined> = {
  struct: (scope, i) => perInstance(scope, (slots) => builtStruct(scope, i, slots)),
  variant: (scope, i) => perInstance(scope, (slots) => builtVariant(scope, i, slots)),
  switch: (scope, i) =>
    switched(scope, i.value, i.targets.length, i.otherwise !== undefined) ??
    perInstance(scope, (slots) => ordered(i.order, i.targets.length, slots)),
  tupleItem: (scope, i) => placeType(scope, partOf(i.src, { kind: 'tuple', index: i.index })),
  structField: (scope, i) => placeType(scope, partOf(i.src, { kind: 'field', field: i.field })),
  variantField: (scope, i) =>
    placeType(scope, partOf(i.src, { kind: 'variant', variant: i.variant, field: i.field })),
  load: (scope, i) => placeType(scope, i.place),
  store: (scope, i) => placeType(scope, i.place),
  reference: (scope, i) => placeType(scope, i.place),
  constant: noPart,
  move: noPart,
  copy: noPart,
  tuple: noPart,
  array: noPart,
  map: noPart,
  append: noPart,
  appendEntry: noPart,
  closure: noPart,
  currentClosure: noPart,
  equal: noPart,
  not: noPart,
  order: noPart,
  primitive: noPart,
  newCell: (scope, i) => perInstance(scope, (slots) => builtType(scope, i, slots)),
  transient: noPart,
  contextConstant: noPart,
  makeContextConstant: noPart,
  jump: noPart,
  branch: noPart,
  return: noPart,
  unreachable: noPart,
  call: noPart,
  currentCall: noPart,
  given: noPart,
  rebound: noPart,
  park: noPart,
  stopped: noPart,
  letGo: noPart,
};

/** A part read of the value in `register` as the place it is: one step from that register. */
function partOf(register: Register, step: PlaceStep): Place {
  return { root: { kind: 'register', register }, path: [step] };
}

function issuesOf(reached: Reached | undefined): readonly string[] {
  return reached !== undefined && 'issue' in reached ? [reached.issue] : [];
}

/** `type` with its alias unfolded. */
function unfolded(scope: PartScope, type: TypeReference): TypeReference {
  const entry = type.kind === 'named' ? scope.types[type.type] : undefined;
  return entry?.kind === 'alias' ? entry.type : type;
}

/** The entry `type` names once unfolded; undefined where it names none. */
function entryOf(scope: PartScope, type: TypeReference): TypeDefinition | undefined {
  const reference = unfolded(scope, type);
  return reference.kind === 'named' ? scope.types[reference.type] : undefined;
}

/** Reads a slot of one dictionary of the entry; nothing where the entry isn't shared. */
type SlotReader = (read: SlotRead) => DictionaryItem | undefined;

/**
 * The first issue `check` finds in one instance the entry runs as: each dictionary's, or the one
 * an entry that isn't shared runs as.
 */
function perInstance(
  scope: PartScope,
  check: (slots: SlotReader) => Reached | undefined,
): Reached | undefined {
  const readers: readonly SlotReader[] =
    scope.dictionaries.length === 0
      ? [() => undefined]
      : scope.dictionaries.map(
          (items) =>
            ({ slot }) =>
              items[slot],
        );
  return readers.map(check).find((reached) => reached !== undefined && 'issue' in reached);
}

/**
 * The type `building` builds in one instance: its register's, or the type its slot's item names,
 * held as the register's type is; undefined where the register or the item is missing or of
 * another kind, which index.ts and references.ts report.
 */
function builtType(scope: PartScope, building: Building, slots: SlotReader): Reached | undefined {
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
function builtStruct(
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
function builtVariant(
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
 * A shared `switch`'s order in one instance: a target for each of its own, each among the
 * switch's targets.
 */
function ordered(
  order: SlotRead | undefined,
  targets: number,
  slots: SlotReader,
): Reached | undefined {
  const item = order === undefined ? undefined : slots(order);
  if (item?.kind !== 'targets') {
    return undefined;
  }
  const outside = item.targets.find((target) => target < 0 || target >= targets);
  return item.targets.length === targets && outside === undefined
    ? undefined
    : {
        issue: `its order ${JSON.stringify(item.targets)} doesn't reorder its ${String(targets)} targets.`,
      };
}

/** A `switch` on `value`: one target per variant at most, and every variant's without `otherwise`. */
function switched(
  scope: PartScope,
  value: Register,
  targets: number,
  otherwise: boolean,
): Reached | undefined {
  const type = scope.entry.registers[value]?.type;
  if (type === undefined) {
    return undefined;
  }
  const entry = entryOf(scope, type);
  if (entry?.kind !== 'enum') {
    return { issue: `it switches on register ${String(value)}, of no enum.` };
  }
  const variants = entry.variants.length;
  if (targets > variants || (!otherwise && targets < variants)) {
    return {
      issue: `its ${String(targets)} targets don't cover ${entry.name}'s ${String(variants)} variants${otherwise ? '' : ' with no otherwise'}.`,
    };
  }
  return undefined;
}

/** The type of the value at `place`, following its path from its root. */
function placeType(scope: PartScope, place: Place): Reached | undefined {
  let reached = rootType(scope, place);
  for (const step of place.path) {
    if (reached === undefined || 'issue' in reached) {
      return reached;
    }
    reached = stepped(scope, reached.type, step);
  }
  return reached;
}

/**
 * What a place's root holds: a register's value, a cell's content, or what a reference refers to;
 * undefined where the register is outside the frame, which index.ts reports.
 */
function rootType(scope: PartScope, { root }: Place): Reached | undefined {
  const held = scope.entry.registers[root.register]?.type;
  if (held === undefined || root.kind === 'register') {
    return held === undefined ? undefined : { type: held };
  }
  const type = unfolded(scope, held);
  if (root.kind === 'reference') {
    return type.kind === 'reference'
      ? { type: type.to }
      : { issue: `register ${String(root.register)} holds no reference.` };
  }
  const entry = entryOf(scope, type);
  if (entry?.kind === 'shared') {
    return { type: { kind: 'named', type: entry.value } };
  }
  const content =
    entry?.kind === 'extern' && entry.role === 'cell' ? entry.arguments[0] : undefined;
  return content === undefined
    ? { issue: `register ${String(root.register)} holds no cell.` }
    : { type: content };
}

/** The type `step` reaches from `from`. */
function stepped(scope: PartScope, from: TypeReference, step: PlaceStep): Reached {
  const type = unfolded(scope, from);
  const entry = entryOf(scope, type);
  switch (step.kind) {
    case 'tuple':
      if (type.kind !== 'tuple') {
        return { issue: `it steps into element ${String(step.index)} of no tuple.` };
      }
      return within('element', step.index, type.elements, 'tuple');
    case 'field':
      if (entry?.kind !== 'struct') {
        return { issue: `it steps into field ${String(step.field)} of no struct.` };
      }
      return within('field', step.field, typesOf(entry.fields), entry.name);
    case 'variant': {
      if (entry?.kind !== 'enum') {
        return { issue: `it steps into variant ${String(step.variant)} of no enum.` };
      }
      const variant = partAt('variant', step.variant, entry.variants, entry.name);
      if ('issue' in variant) {
        return variant;
      }
      const { name, fields } = variant.part;
      return within('field', step.field, typesOf(fields), `${entry.name}.${name}`);
    }
    default: {
      const unhandled: never = step;
      return unhandled;
    }
  }
}

/** Part `index` of `parts`, or why it is outside them (`of` names their owner). */
function partAt<Part>(
  what: string,
  index: number,
  parts: readonly Part[],
  of: string,
): { readonly part: Part } | { readonly issue: string } {
  const issue = outsideIssue(what, index, parts.length, of);
  // `outsideIssue` is undefined exactly where `index` lands among `parts`.
  return issue === undefined ? { part: parts[index] as Part } : { issue };
}

/** The type of part `index` of `parts`, or why it is outside them. */
function within(what: string, index: number, parts: readonly TypeReference[], of: string): Reached {
  const found = partAt(what, index, parts, of);
  return 'issue' in found ? found : { type: found.part };
}

function typesOf(fields: readonly Field[]): readonly TypeReference[] {
  return fields.map(({ type }) => type);
}

function counted(what: string, given: number, declared: number, of: string): Reached | undefined {
  return given === declared ? undefined : { issue: `${what} aren't ${of}'s ${String(declared)}.` };
}

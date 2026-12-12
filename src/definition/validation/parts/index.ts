/**
 * Where code steps into a value's parts, each index lands among the parts its type has: a tuple's
 * elements, a struct's fields, an enum's variants and a variant's fields, read, built, switched on
 * or followed along a place's path. Operands' own indices are ../index.ts's.
 *
 * - The type stepped into is the register's (../tables/functions.ts): every register is typed, so
 *   a part's index is checked against the code alone.
 * - A shared entry's register holds one member's type, which only its representation holds for
 *   the others (definition.md, "Dictionaries"): a value built from a slot is checked once per
 *   dictionary, and once per pass of a field loop run at run time, as the type its item names, held
 *   as its register's type is. A field read from a slot is of the instance's or pass's own struct,
 *   which no register's type names: only its item's kind is checked (index.ts).
 * - A recursive alias unfolds in one step to the tuple or function it names (its schema allows
 *   no other); nothing else changes a type's parts.
 */

import { type Handlers, handlerOf } from '../../../foundation/structures/kind-table.ts';
import type { Instruction, InstructionOf } from '../../instructions/instruction.ts';
import type { Place, PlaceStep } from '../../instructions/places.ts';
import type { Register } from '../../operands.ts';
import type { DictionaryItem, SlotRead } from '../../tables/dictionaries.ts';
import type { Field, TypeReference } from '../../tables/types.ts';
import { builtBlankStruct, builtIntoUnion, builtStruct, builtType, builtVariant } from './built.ts';
import {
  entryOf,
  type PartScope,
  partAt,
  type Reached,
  type SlotReader,
  unfolded,
} from './scope.ts';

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
  blankStruct: (scope, i) => perInstance(scope, (slots) => builtBlankStruct(scope, i, slots)),
  variant: (scope, i) => perInstance(scope, (slots) => builtVariant(scope, i, slots)),
  intoUnion: (scope, i) => perInstance(scope, (slots) => builtIntoUnion(scope, i, slots)),
  literalOf: (scope, i) => literalRead(scope, i.src),
  switch: (scope, i) =>
    switched(scope, i) ?? perInstance(scope, (slots) => ordered(i.order, i.targets.length, slots)),
  tupleItem: (scope, i) => placeType(scope, partOf(i.src, { kind: 'tuple', index: i.index })),
  structField: (scope, i) => placeType(scope, partOf(i.src, { kind: 'field', field: i.field })),
  variantField: (scope, i) =>
    placeType(scope, partOf(i.src, { kind: 'variant', variant: i.variant, field: i.field })),
  load: (scope, i) => placeType(scope, i.place),
  store: (scope, i) => placeType(scope, i.place),
  reference: (scope, i) => plainReference(scope, i.place),
  lend: (scope, i) => lentPlace(scope, i.place),
  endLend: noPart,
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

/**
 * The first issue `check` finds in one instance the entry runs as, at one pass of its field loops:
 * each dictionary's, or the one an entry that isn't shared runs as.
 */
function perInstance(
  scope: PartScope,
  check: (slots: SlotReader) => Reached | undefined,
): Reached | undefined {
  const readers: readonly SlotReader[] =
    scope.dictionaries.length === 0 ? [() => undefined] : scope.dictionaries.flatMap(passReaders);
  return readers.map(check).find((reached) => reached !== undefined && 'issue' in reached);
}

/** A reader of `items` at each pass the longest of its `passes` items has, or one where none. */
function passReaders(items: readonly DictionaryItem[]): readonly SlotReader[] {
  const passes = Math.max(
    1,
    ...items.map((item) => (item.kind === 'passes' ? item.items.length : 0)),
  );
  return Array.from(
    { length: passes },
    (_, pass): SlotReader =>
      ({ slot, pass: counter }) => {
        const item = items[slot];
        if (counter === undefined) {
          return item?.kind === 'passes' ? undefined : item;
        }
        return item?.kind === 'passes' ? item.items[pass] : undefined;
      },
  );
}

/**
 * A shared `switch`'s order in one instance: for each variant of its own, up to its last without
 * `otherwise`, a position among the switch's targets.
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
  return outside === undefined
    ? undefined
    : {
        issue: `its order ${JSON.stringify(item.targets)} lands outside its ${String(targets)} targets.`,
      };
}

/**
 * A `switch` on an enum; unless an order places its variants (`ordered`), one target per variant
 * at most, and every variant's without `otherwise`.
 */
function switched(scope: PartScope, i: InstructionOf<'switch'>): Reached | undefined {
  const type = scope.entry.registers[i.value]?.type;
  if (type === undefined) {
    return undefined;
  }
  const entry = entryOf(scope, type);
  if (entry?.kind !== 'enum') {
    return { issue: `it switches on register ${String(i.value)}, of no enum.` };
  }
  const variants = entry.variants.length;
  const targets = i.targets.length;
  const otherwise = i.otherwise !== undefined;
  if (i.order === undefined && (targets > variants || (!otherwise && targets < variants))) {
    return {
      issue: `its ${String(targets)} targets don't cover ${entry.name}'s ${String(variants)} variants${otherwise ? '' : ' with no otherwise'}.`,
    };
  }
  return undefined;
}

/** A literal read of `src`: a union of literals, each of its variants stating one. */
function literalRead(scope: PartScope, src: Register): Reached | undefined {
  const type = scope.entry.registers[src]?.type;
  const entry = type === undefined ? undefined : entryOf(scope, type);
  return type === undefined ||
    (entry?.kind === 'enum' && entry.variants.every((each) => each.literal !== undefined))
    ? undefined
    : { issue: `it reads the literal of register ${String(src)}, of no union of literals.` };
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

/** The type `step` reaches from `from`; undefined past a field read from a slot. */
function stepped(scope: PartScope, from: TypeReference, step: PlaceStep): Reached | undefined {
  const type = unfolded(scope, from);
  const entry = entryOf(scope, type);
  switch (step.kind) {
    case 'tuple':
      if (type.kind !== 'tuple') {
        return { issue: `it steps into element ${String(step.index)} of no tuple.` };
      }
      return within('element', step.index, type.elements, 'tuple');
    case 'field':
      if (typeof step.field !== 'number') {
        return undefined;
      }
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
    case 'element':
      return elementType(scope, type, step.key);
    default: {
      const unhandled: never = step;
      return unhandled;
    }
  }
}

/**
 * The type of an `Array`'s or a `Map`'s element, whose container the type table says, stepped
 * into by a key of the container's key type: an array's an `Int`, a position, a map's its `K`.
 */
function elementType(scope: PartScope, from: TypeReference, key: Register): Reached {
  const entry = entryOf(scope, from);
  const role = entry?.kind === 'extern' ? entry.role : undefined;
  if (entry?.kind !== 'extern' || (role !== 'array' && role !== 'map')) {
    return { issue: 'it steps into an element of no array or map.' };
  }
  const [keyType, element] =
    role === 'map'
      ? entry.arguments
      : [{ kind: 'primitive', name: 'Int' } as const, entry.arguments[0]];
  const given = scope.entry.registers[key]?.type;
  if (element === undefined || keyType === undefined) {
    return { issue: `${entry.name} names no element type.` };
  }
  return given !== undefined && sameType(scope, given, keyType)
    ? { type: element }
    : {
        issue: `it steps into an element of ${entry.name} by register ${String(key)}, which holds no key of it.`,
      };
}

/** Whether two type references name one type, aliases unfolded. */
function sameType(scope: PartScope, first: TypeReference, second: TypeReference): boolean {
  return JSON.stringify(unfolded(scope, first)) === JSON.stringify(unfolded(scope, second));
}

/**
 * A plain reference's place: one stepping into no element, which a lend must reach, so the run
 * holds and checks its containers (../../instructions/places.ts).
 */
function plainReference(scope: PartScope, place: Place): Reached | undefined {
  return place.path.some((step) => step.kind === 'element')
    ? { issue: 'it refers into an element, which only a lend may.' }
    : placeType(scope, place);
}

/** A lend's place: one stepping into an element, rooted at a cell or a reference, as a reference's is. */
function lentPlace(scope: PartScope, place: Place): Reached | undefined {
  if (place.root.kind === 'register') {
    return { issue: 'it lends a place rooted at a register, which no reference refers into.' };
  }
  if (!place.path.some((step) => step.kind === 'element')) {
    return { issue: 'it lends a place that steps into no element.' };
  }
  return placeType(scope, place);
}

/** The type of part `index` of `parts`, or why it is outside them. */
function within(what: string, index: number, parts: readonly TypeReference[], of: string): Reached {
  const found = partAt(what, index, parts, of);
  return 'issue' in found ? found : { type: found.part };
}

function typesOf(fields: readonly Field[]): readonly TypeReference[] {
  return fields.map(({ type }) => type);
}

/**
 * The operands folding lets instances differ in (docs/arch/definition.md, "Generics"), one home per
 * instruction kind: what a class's shape blanks of each, and how the shared entry reads it from a
 * dictionary where its members differ.
 *
 * - **Blanked and shared in one table,** so an operand is blanked only where a slot can hold it: a
 *   kind or operand left out must be equal for instances to fold.
 * - **Register types** are compared by representation (classes.ts); a struct, variant or cell built
 *   reads its exact type from a slot, so a value carries its own instance's type. What only states a
 *   register's type, as the variant a `variantField` reads a field of, is the shared entry's own
 *   member's, as its registers' types are: the run reads the field by its index alone.
 * - **An instance named** (a call's or a closure's, one operand) is the entry it folded into and
 *   its dictionary (`instanceOf`). Members naming one instance name it fixed; one shared entry's
 *   different dictionaries are a slot, or the running one's own where each member calls itself;
 *   different entries are a slot's instance.
 * - **A class of one** shares its code as any class does: every operand is alike, so it names the
 *   instances it calls and reads no slot.
 * - **A slot an entry reads already** is its own, a field loop's per pass (field-loops/): part of
 *   the shape, each member's item its own (index.ts), so it is shared as it is.
 * - **The passes of a field loop** share their code as instances do (field-loops/), each a member.
 */

import { encodeJson } from '../../../../definition/formats/codec.ts';
import type {
  Instruction,
  InstructionOf,
} from '../../../../definition/instructions/instruction.ts';
import type { Place } from '../../../../definition/instructions/places.ts';
import type { FunctionId } from '../../../../definition/table-ids.ts';
import type {
  DictionaryItem,
  DictionaryOperand,
  InstanceOperand,
  SlotRead,
} from '../../../../definition/tables/dictionaries.ts';
import {
  type Building,
  builtTypeOf,
  type CodeFunction,
} from '../../../../definition/tables/functions.ts';
import type { InstanceReference } from '../../../../definition/tables/instance-reference.ts';
import { disposeOf } from '../../../../definition/tables/type-facts.ts';
import type { TypeDefinition } from '../../../../definition/tables/types.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';

/** What the entry an instruction stands in reads of its program. */
export interface MemberScope {
  readonly entry: Pick<CodeFunction, 'registers' | 'captures'>;
  readonly types: readonly TypeDefinition[];
}

/** An item code reads for one instance or one pass: neither a field loop's per pass nor an extern's type. */
export type PassItem = Exclude<DictionaryItem, { readonly kind: 'passes' | 'signatureType' }>;

/** What sharing one instruction among a class's members reads, and where it puts a slot. */
export interface Sharing {
  /**
   * The members, their shared entry's first, each with the index it was lowered at; a field loop's
   * passes, which are no entries, with none.
   */
  readonly members: readonly (MemberScope & { readonly index: FunctionId | undefined })[];
  /** The instance an entry folded into, or the entry itself where it didn't. */
  readonly instanceOf: (entry: FunctionId) => InstanceReference;
  /** The slot holding each member's item, by member. */
  readonly slot: (items: readonly PassItem[]) => SlotRead;
  /**
   * Whether the members' `values` are one the shared entry holds alike, needing no slot: a
   * class's where they are equal (`allAlike`); never a loop's passes', so that instances whose
   * passes differ in what they read and those whose passes don't share one shape.
   */
  readonly alike: (values: readonly unknown[]) => boolean;
}

interface Foldable<Instruction> {
  /** `instruction` with what a slot may hold blanked, as its class's shape reads it. */
  readonly blanked: (instruction: Instruction, scope: MemberScope) => unknown;
  /** The shared entry's instruction, given each member's at its place. */
  readonly shared: (each: readonly Instruction[], sharing: Sharing) => Instruction;
}

type FoldableKind =
  | 'constant'
  | 'struct'
  | 'blankStruct'
  | 'variant'
  | 'variantField'
  | 'intoUnion'
  | 'structField'
  | 'newCell'
  | 'switch'
  | 'closure'
  | 'call'
  | 'load'
  | 'store'
  | 'reference';

/** A struct or a struct still blank, its type read from a slot where members differ in it. */
const structFoldable = { blanked: (i) => i, shared: sharedBuiltType } satisfies Foldable<Building>;

/** An instruction reaching a place, the fields its path steps into read from slots where members differ. */
function placeFoldable<Reaching extends { readonly place: Place }>(): Foldable<Reaching> {
  return {
    blanked: (i) => ({ ...i, place: blankedPlace(i.place) }),
    shared: (each, sharing) => {
      const [first = unreachable('A class has members.')] = each;
      const path = first.place.path.map((step, at) => {
        if (step.kind !== 'field' || typeof step.field !== 'number') {
          return step;
        }
        const items = each.map(
          ({ place }): PassItem => ({
            kind: 'field',
            field: fieldOf(place.path[at] ?? unreachable('Members step alike.')),
          }),
        );
        return sharing.alike(items) ? step : { ...step, field: sharing.slot(items) };
      });
      return { ...first, place: { ...first.place, path } };
    },
  };
}

const foldables: { readonly [Kind in FoldableKind]: Foldable<InstructionOf<Kind>> } = {
  constant: {
    blanked: (i) => (typeof i.constant === 'number' ? { ...i, constant: undefined } : i),
    shared: (each, sharing) =>
      ownOr(
        each,
        ({ constant }) => constant,
        () =>
          sharedOr(each, sharing, {
            item: (i) => ({ kind: 'constant', constant: plainOf(i.constant) }),
            differing: (constant) => ({ constant }),
          }),
      ),
  },
  struct: structFoldable,
  blankStruct: structFoldable,
  variant: {
    blanked: (i) => (typeof i.variant === 'number' ? { ...i, variant: undefined } : i),
    shared: (each, sharing) => {
      const typed = sharedBuiltType(each, sharing);
      return ownOr(
        each,
        ({ variant }) => variant,
        () =>
          sharedOr(each, sharing, {
            item: (i) => ({ kind: 'variant', variant: plainOf(i.variant) }),
            differing: (variant) => ({ variant }),
            same: typed,
          }),
        typed,
      );
    },
  },
  structField: {
    blanked: (i) => (typeof i.field === 'number' ? { ...i, field: undefined } : i),
    shared: (each, sharing) =>
      ownOr(
        each,
        ({ field }) => field,
        () =>
          sharedOr(each, sharing, {
            item: (i) => ({ kind: 'field', field: plainOf(i.field) }),
            differing: (field) => ({ field }),
          }),
      ),
  },
  variantField: {
    blanked: ({ variant: _, ...rest }) => rest,
    shared: ([first = unreachable('A class has members.')]) => first,
  },
  newCell: {
    blanked: (i, scope) => ({ ...i, disposes: cellDispose(scope, i) !== undefined }),
    shared: (each, sharing) => {
      const [first] = each;
      const disposes = each.map((i, at) => cellDispose(memberAt(sharing, at), i));
      return allAlike(disposes)
        ? (first ?? unreachable('A class has members.'))
        : sharedBuiltType(each, sharing);
    },
  },
  switch: {
    blanked: ({ targets, ...rest }) => ({ ...rest, targets: distinctTargets(targets) }),
    shared: (each, sharing) => {
      const [first] = each;
      const shared = first ?? unreachable('A class has members.');
      if (sharing.alike(each.map((i) => i.targets))) {
        return shared;
      }
      const targets = distinctTargets(shared.targets);
      const order = sharing.slot(
        each.map((i) => ({
          kind: 'targets',
          targets: i.targets.map((target) => targets.indexOf(target)),
        })),
      );
      return { ...shared, targets, order };
    },
  },
  intoUnion: {
    blanked: (i) => (i.placement.kind === 'slot' ? i : { ...i, placement: undefined }),
    shared: (each, sharing) => {
      const [first = unreachable('A class has members.')] = each;
      const placements =
        first.placement.kind === 'slot'
          ? undefined
          : each.map((i) =>
              i.placement.kind === 'slot' ? unreachable('Members place alike.') : i.placement,
            );
      const placed =
        placements === undefined
          ? first
          : sharedOr(each, sharing, {
              item: (_, at): PassItem => ({
                kind: 'placement',
                placement: placements[at] ?? unreachable(`No member ${String(at)}.`),
              }),
              differing: (slot) => ({ placement: { kind: 'slot' as const, ...slot } }),
            });
      const { type } = sharedBuiltType(each, sharing);
      return placements?.every(({ kind }) => kind === 'itself') || type === undefined
        ? placed
        : { ...placed, type };
    },
  },
  closure: {
    blanked: (i) => (i.instance.kind === 'slot' ? i : { ...i, instance: undefined }),
    shared: (each, sharing) => {
      const [first = unreachable('A class has members.')] = each;
      if (first.instance.kind === 'slot') {
        return first;
      }
      const named = each.map((i) => namedBy(i.instance, sharing));
      return { ...first, instance: sharedInstance(named, sharing, false) };
    },
  },
  call: {
    blanked: (i) => (i.callee.kind === 'function' ? { ...i, callee: { kind: i.callee.kind } } : i),
    shared: (each, sharing) => {
      const [first = unreachable('A class has members.')] = each;
      if (first.callee.kind !== 'function') {
        return first;
      }
      const named = each.map(({ callee }) =>
        callee.kind === 'value'
          ? unreachable("A class's members call alike.")
          : namedBy(callee, sharing),
      );
      const calledSelf = each.every(
        ({ callee }, at) =>
          callee.kind === 'function' && callee.function === memberAt(sharing, at).index,
      );
      return { ...first, callee: sharedInstance(named, sharing, calledSelf) };
    },
  },
  load: placeFoldable(),
  store: placeFoldable(),
  reference: placeFoldable(),
};

/** The kinds of instruction that fold, each as `Foldable` over any instruction. */
const foldableKinds: ReadonlyMap<string, Foldable<Instruction>> = new Map(
  Object.entries(foldables) as [string, Foldable<Instruction>][],
);

/** `instruction` as its class's shape reads it: with its foldable operands blanked. */
export function blankedOf(instruction: Instruction, scope: MemberScope): unknown {
  return foldableKinds.get(instruction.kind)?.blanked(instruction, scope) ?? instruction;
}

/** The shared entry's instruction at a place, from `each` member's there. */
export function sharedOf(each: readonly Instruction[], sharing: Sharing): Instruction {
  const [first] = each;
  const shared = first ?? unreachable('A class has members.');
  return foldableKinds.get(shared.kind)?.shared(each, sharing) ?? shared;
}

/**
 * The instruction `each` member's are shared into: the first, where `operand` of it reads a slot
 * of its own (the banner), else `shared`'s; `same`, if given, stands for the first.
 */
function ownOr<Instruction>(
  each: readonly Instruction[],
  operand: (instruction: Instruction) => unknown,
  shared: () => Instruction,
  same?: Instruction,
): Instruction {
  const [first = unreachable('A class has members.')] = each;
  const read = operand(first);
  return typeof read === 'object' && read !== null ? (same ?? first) : shared();
}

/** `place` with the fields its path steps into blanked, where it names them. */
function blankedPlace(place: Place): unknown {
  return {
    ...place,
    path: place.path.map((step) =>
      step.kind === 'field' && typeof step.field === 'number' ? { kind: step.kind } : step,
    ),
  };
}

/** The field a step lowering wrote steps into. */
function fieldOf(step: Place['path'][number]): number {
  return step.kind === 'field' ? plainOf(step.field) : unreachable('Members step alike.');
}

/** How one operand of `Instruction` is shared: each member's item, and the operand reading a slot. */
interface SharedOperand<Instruction> {
  readonly item: (instruction: Instruction, at: number) => PassItem;
  readonly differing: (slot: SlotRead) => Partial<Instruction>;
  /** The instruction the operand is shared into; `each`'s first unless given. */
  readonly same?: Instruction;
}

/**
 * The instruction `operand` is shared into, its operand reading a slot of each member's item where
 * those items differ.
 */
function sharedOr<Instruction>(
  each: readonly Instruction[],
  sharing: Sharing,
  {
    item,
    differing,
    same = each[0] ?? unreachable('A class has members.'),
  }: SharedOperand<Instruction>,
): Instruction {
  const items = each.map(item);
  return sharing.alike(items) ? same : { ...same, ...differing(sharing.slot(items)) };
}

/**
 * The first of `each` building, its type read from a slot where members build different ones;
 * the first as it is where it reads its type from a slot of its own already.
 */
function sharedBuiltType<Built extends Building>(each: readonly Built[], sharing: Sharing): Built {
  const [first = unreachable('A class has members.')] = each;
  if (first.type !== undefined) {
    return first;
  }
  const items = each.map(builtTypeItem(sharing));
  return sharing.alike(items) ? first : { ...first, type: sharing.slot(items) };
}

/** The item of the type each member builds a value of. */
function builtTypeItem(sharing: Sharing): (instruction: Building, at: number) => PassItem {
  return (building, at) => ({ kind: 'type', type: builtTypeIn(memberAt(sharing, at), building) });
}

/** The `dispose` a cell made in `dst` runs: its named type's, if it declares one. */
function cellDispose(
  { entry, types }: MemberScope,
  building: Building,
): InstanceReference | undefined {
  const type = builtTypeOf(entry, building);
  return typeof type === 'number' ? disposeOf(types, type) : undefined;
}

/** The named type a member, lowered and never read from a slot, builds a value of. */
function builtTypeIn({ entry }: MemberScope, building: Building): number {
  const type = builtTypeOf(entry, building);
  return typeof type === 'number'
    ? type
    : unreachable(`Register ${String(building.dst)} builds no named type.`);
}

/** The instance `operand`, as lowering wrote it, names: an entry, never yet a slot's. */
function namedBy(operand: InstanceOperand, sharing: Sharing): InstanceReference {
  return operand.kind === 'function'
    ? sharing.instanceOf(operand.function)
    : unreachable('Lowering reads no slot.');
}

/**
 * The operand naming, in the shared entry, the instances `named` by member: the entry they are all
 * of, with no dictionary or a fixed one where all name one instance, the running one's own where
 * every member names itself (`calledSelf`, with nothing captured), else a slot's; a slot's instance
 * where they name different entries.
 */
function sharedInstance(
  named: readonly InstanceReference[],
  sharing: Sharing,
  calledSelf: boolean,
): InstanceOperand {
  const entry = sharing.alike(named.map((instance) => instance.function))
    ? named[0]?.function
    : undefined;
  const slotted = () => sharing.slot(named.map((instance) => ({ kind: 'instance', ...instance })));
  if (entry === undefined) {
    return { kind: 'slot', ...slotted() };
  }
  const dictionary = sharedDictionary(named, sharing, calledSelf, slotted);
  return { kind: 'function', function: entry, ...(dictionary === undefined ? {} : { dictionary }) };
}

/** The dictionary the instances `named` of one entry pass: none, a fixed one, the own or a slot's. */
function sharedDictionary(
  named: readonly InstanceReference[],
  sharing: Sharing,
  calledSelf: boolean,
  slotted: () => SlotRead,
): DictionaryOperand | undefined {
  const [first] = named;
  if (sharing.alike(named)) {
    return first?.dictionary === undefined
      ? undefined
      : { kind: 'fixed', dictionary: first.dictionary };
  }
  if (calledSelf && sharing.members.every((member) => member.entry.captures === 0)) {
    return { kind: 'own' };
  }
  return { kind: 'slot', ...slotted() };
}

function memberAt(sharing: Sharing, at: number): Sharing['members'][number] {
  return sharing.members[at] ?? unreachable(`No member ${String(at)}.`);
}

/** An operand lowering wrote, never yet read from a slot. */
function plainOf(operand: number | SlotRead): number {
  return typeof operand === 'number' ? operand : unreachable('Lowering reads no slot.');
}

/** A switch's targets, each once, in order: what its members' orders index (`switch`). */
function distinctTargets(targets: readonly number[]): number[] {
  return [...new Set(targets)].sort((a, b) => a - b);
}

/** Whether `values` are alike, part for part: each read as canonical text once. */
export function allAlike(values: readonly unknown[]): boolean {
  const [first, ...others] = values;
  if (others.every((each) => each === first)) {
    return true;
  }
  const texts = values.map((each) => (each === undefined ? undefined : encodeJson(each)));
  return texts.every((each) => each === texts[0]);
}

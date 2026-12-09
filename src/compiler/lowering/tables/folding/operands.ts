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
 */

import { encodeJson } from '../../../../definition/formats/codec.ts';
import type {
  Instruction,
  InstructionOf,
} from '../../../../definition/instructions/instruction.ts';
import type { FunctionId } from '../../../../definition/table-ids.ts';
import type {
  DictionaryItem,
  DictionaryOperand,
  InstanceOperand,
  InstanceReference,
  SlotRead,
} from '../../../../definition/tables/dictionaries.ts';
import {
  type Building,
  builtTypeOf,
  type CodeFunction,
} from '../../../../definition/tables/functions.ts';
import { disposeOf } from '../../../../definition/tables/type-facts.ts';
import type { TypeDefinition } from '../../../../definition/tables/types.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';

/** What the entry an instruction stands in reads of its program. */
export interface MemberScope {
  readonly entry: CodeFunction;
  readonly types: readonly TypeDefinition[];
}

/** What sharing one instruction among a class's members reads, and where it puts a slot. */
export interface Sharing {
  /** The members, their shared entry's first, each with the index it was lowered at. */
  readonly members: readonly (MemberScope & { readonly index: FunctionId })[];
  /** The instance an entry folded into, or the entry itself where it didn't. */
  readonly instanceOf: (entry: FunctionId) => InstanceReference;
  /** The slot holding each member's item, by member. */
  readonly slot: (items: readonly DictionaryItem[]) => SlotRead;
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
  | 'variant'
  | 'variantField'
  | 'intoUnion'
  | 'newCell'
  | 'switch'
  | 'closure'
  | 'call';

const foldables: { readonly [Kind in FoldableKind]: Foldable<InstructionOf<Kind>> } = {
  constant: {
    blanked: ({ constant: _, ...rest }) => rest,
    shared: (each, sharing) =>
      sharedOr(each, sharing, {
        item: (i) => ({ kind: 'constant', constant: plainOf(i.constant) }),
        differing: (constant) => ({ constant }),
      }),
  },
  struct: {
    blanked: (i) => i,
    shared: (each, sharing) =>
      sharedOr(each, sharing, { item: builtTypeItem(sharing), differing: (type) => ({ type }) }),
  },
  variant: {
    blanked: ({ variant: _, ...rest }) => rest,
    shared: (each, sharing) => {
      const typed = sharedOr(each, sharing, {
        item: builtTypeItem(sharing),
        differing: (type) => ({ type }),
      });
      return sharedOr(each, sharing, {
        item: (i) => ({ kind: 'variant', variant: plainOf(i.variant) }),
        differing: (variant) => ({ variant }),
        same: typed,
      });
    },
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
        : sharedOr(each, sharing, {
            item: builtTypeItem(sharing),
            differing: (type) => ({ type }),
          });
    },
  },
  switch: {
    blanked: ({ targets, ...rest }) => ({ ...rest, targets: distinctTargets(targets) }),
    shared: (each, sharing) => {
      const [first] = each;
      const shared = first ?? unreachable('A class has members.');
      if (allAlike(each.map((i) => i.targets))) {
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
    blanked: ({ placement: _, ...rest }) => rest,
    shared: (each, sharing) => {
      const placements = each.map((i) =>
        i.placement.kind === 'slot' ? unreachable('Lowering reads no slot.') : i.placement,
      );
      const placed = sharedOr(each, sharing, {
        item: (_, at): DictionaryItem => ({
          kind: 'placement',
          placement: placements[at] ?? unreachable(`No member ${String(at)}.`),
        }),
        differing: (slot) => ({ placement: { kind: 'slot' as const, ...slot } }),
      });
      return placements.every(({ kind }) => kind === 'itself')
        ? placed
        : sharedOr(each, sharing, {
            item: builtTypeItem(sharing),
            differing: (type) => ({ type }),
            same: placed,
          });
    },
  },
  closure: {
    blanked: ({ instance: _, ...rest }) => rest,
    shared: (each, sharing) => {
      const [first = unreachable('A class has members.')] = each;
      const named = each.map((i) => namedBy(i.instance, sharing));
      return { ...first, instance: sharedInstance(named, sharing, false) };
    },
  },
  call: {
    blanked: (i) => (i.callee.kind === 'value' ? i : { ...i, callee: { kind: i.callee.kind } }),
    shared: (each, sharing) => {
      const [first = unreachable('A class has members.')] = each;
      if (first.callee.kind === 'value') {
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

/** How one operand of `Instruction` is shared: each member's item, and the operand reading a slot. */
interface SharedOperand<Instruction> {
  readonly item: (instruction: Instruction, at: number) => DictionaryItem;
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
  return allAlike(items) ? same : { ...same, ...differing(sharing.slot(items)) };
}

/** The item of the type each member builds a value of. */
function builtTypeItem(sharing: Sharing): (instruction: Building, at: number) => DictionaryItem {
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
  const entry = commonEntry(named);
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
  if (allAlike(named)) {
    return first?.dictionary === undefined
      ? undefined
      : { kind: 'fixed', dictionary: first.dictionary };
  }
  if (calledSelf && sharing.members.every((member) => member.entry.captures === 0)) {
    return { kind: 'own' };
  }
  return { kind: 'slot', ...slotted() };
}

/** The entry every instance of `named` is of; undefined where they differ. */
function commonEntry(named: readonly InstanceReference[]): FunctionId | undefined {
  const [first, ...others] = named;
  return first !== undefined && others.every((each) => each.function === first.function)
    ? first.function
    : undefined;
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
function allAlike(values: readonly unknown[]): boolean {
  const [first, ...others] = values;
  if (others.every((each) => each === first)) {
    return true;
  }
  const texts = values.map((each) => (each === undefined ? undefined : encodeJson(each)));
  return texts.every((each) => each === texts[0]);
}

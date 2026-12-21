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
 * - **An instance named** (a call's or a closure's, one operand) is the instance its entry folded
 *   into (`instanceOf`). Members naming one instance name it fixed; members each calling itself
 *   name the running one; any others a slot's, whose items codegen calls directly where they
 *   share an entry.
 * - **A class of one** shares its code as any class does: every operand is alike, so it names the
 *   instances it calls and reads no slot.
 * - **A slot an entry reads already** is its own, a field loop's per pass (field-loops/): part of
 *   the shape, each member's item its own (index.ts), so it is shared as it is.
 * - **The passes of a field loop** share their code as instances do (field-loops/), each a member.
 */

import type {
  Instruction,
  InstructionOf,
} from '../../../../definition/instructions/instruction.ts';
import type { Place } from '../../../../definition/instructions/places.ts';
import type { TypeId } from '../../../../definition/table-ids.ts';
import {
  type InstanceOperand,
  isSlot,
  type SlotRead,
} from '../../../../definition/tables/dictionaries.ts';
import { type Building, builtTypeOf } from '../../../../definition/tables/functions.ts';
import type { InstanceReference } from '../../../../definition/tables/instance-reference.ts';
import { disposeOf } from '../../../../definition/tables/type-facts.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { allAlike, type MemberScope, type PassItem, type Sharing } from './sharing.ts';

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
        if (step.kind !== 'field' || isSlot(step.field)) {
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
    blanked: (i) => (isSlot(i.constant) ? i : { ...i, constant: undefined }),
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
    blanked: (i) => (isSlot(i.variant) ? i : { ...i, variant: undefined }),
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
    blanked: (i) => (isSlot(i.field) ? i : { ...i, field: undefined }),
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
      const own = first ?? unreachable('A class has members.');
      const scopes = each.map((i, at) => [memberAt(sharing, at), i] as const);
      const stated = sharing.typesCells
        ? scopes.map(([scope, i]) => sharedStructOf(scope, i))
        : scopes.map(([scope, i]) => cellDispose(scope, i));
      return allAlike(stated) ? own : sharedBuiltType(each, sharing);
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
    blanked: (i) => (isSlot(i.placement) ? i : { ...i, placement: undefined }),
    shared: (each, sharing) => {
      const [first = unreachable('A class has members.')] = each;
      const placements = isSlot(first.placement)
        ? undefined
        : each.map((i) =>
            isSlot(i.placement) ? unreachable('Members place alike.') : i.placement,
          );
      const placed =
        placements === undefined
          ? first
          : sharedOr(each, sharing, {
              item: (_, at): PassItem => ({
                kind: 'placement',
                placement: placements[at] ?? unreachable(`No member ${String(at)}.`),
              }),
              differing: (placement) => ({ placement }),
            });
      const { type } = sharedBuiltType(each, sharing);
      return placements?.every(({ kind }) => kind === 'itself') || type === undefined
        ? placed
        : { ...placed, type };
    },
  },
  closure: {
    blanked: (i) => (isSlot(i.instance) ? i : { ...i, instance: undefined }),
    shared: (each, sharing) => {
      const [first = unreachable('A class has members.')] = each;
      if (isSlot(first.instance)) {
        return first;
      }
      const named = each.map((i) => namedBy(i.instance, sharing));
      return { ...first, instance: sharedInstance(named, sharing, false) };
    },
  },
  call: {
    blanked: (i) => (i.callee.kind === 'entry' ? { ...i, callee: { kind: i.callee.kind } } : i),
    shared: (each, sharing) => {
      const [first = unreachable('A class has members.')] = each;
      if (first.callee.kind !== 'entry') {
        return first;
      }
      const named = each.map(({ callee }) =>
        callee.kind === 'value'
          ? unreachable("A class's members call alike.")
          : namedBy(callee, sharing),
      );
      const calledSelf = each.every(
        ({ callee }, at) =>
          callee.kind === 'entry' && callee.function === memberAt(sharing, at).index,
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
  return isSlot(operand(first)) ? (same ?? first) : shared();
}

/** `place` with the fields its path steps into blanked, where it names them. */
function blankedPlace(place: Place): unknown {
  return {
    ...place,
    path: place.path.map((step) =>
      step.kind === 'field' && !isSlot(step.field) ? { kind: step.kind } : step,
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

/** The shared struct a cell made in `dst` is the value of; none for a variable's cell. */
function sharedStructOf({ entry, types }: MemberScope, building: Building): TypeId | undefined {
  const type = builtTypeOf(entry, building);
  return type === undefined || isSlot(type) || types[type]?.kind !== 'shared' ? undefined : type;
}

/** The `dispose` a cell made in `dst` runs: its named type's, if it declares one. */
function cellDispose(
  { entry, types }: MemberScope,
  building: Building,
): InstanceReference | undefined {
  const type = builtTypeOf(entry, building);
  return type === undefined || isSlot(type) ? undefined : disposeOf(types, type);
}

/** The named type a member, lowered and never read from a slot, builds a value of. */
function builtTypeIn({ entry }: MemberScope, building: Building): number {
  const type = builtTypeOf(entry, building);
  return type === undefined || isSlot(type)
    ? unreachable(`Register ${String(building.dst)} builds no named type.`)
    : type;
}

/** The instance `operand`, as lowering wrote it, names: an entry's, never yet a slot's. */
function namedBy(operand: InstanceOperand, sharing: Sharing): InstanceReference {
  return operand.kind === 'entry'
    ? sharing.instanceOf(operand.function)
    : unreachable('Lowering names entries alone.');
}

/**
 * The operand naming, in the shared entry, the instances `named` by member: the one they all name,
 * the running one where every member names itself (`calledSelf`, with nothing captured), else a
 * slot's.
 */
function sharedInstance(
  named: readonly InstanceReference[],
  sharing: Sharing,
  calledSelf: boolean,
): InstanceOperand {
  const [first] = named;
  if (first !== undefined && sharing.alike(named)) {
    return first;
  }
  if (calledSelf && sharing.members.every((member) => member.entry.captures.length === 0)) {
    return { kind: 'own' };
  }
  return sharing.slot(named.map((instance) => ({ kind: 'instance', instance })));
}

function memberAt(sharing: Sharing, at: number): Sharing['members'][number] {
  return sharing.members[at] ?? unreachable(`No member ${String(at)}.`);
}

/** An operand lowering wrote, never yet read from a slot. */
function plainOf(operand: number | SlotRead): number {
  return isSlot(operand) ? unreachable('Lowering reads no slot.') : operand;
}

/** A switch's targets, each once, in order: what its members' orders index (`switch`). */
function distinctTargets(targets: readonly number[]): number[] {
  return [...new Set(targets)].sort((a, b) => a - b);
}

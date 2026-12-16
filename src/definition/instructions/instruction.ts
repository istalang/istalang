/**
 * The instruction set: one discriminated union over every family, and what each instruction
 * points at.
 *
 * `operandsOf` is a typed table with one entry per kind, so adding an instruction fails
 * compilation until its operands are listed. Everything that walks references (validation, the
 * ownership verifier, codegen's register analyses) uses it instead of knowing instruction shapes.
 */

import { z } from 'zod';
import { type Handlers, handlerOf } from '../../foundation/structures/kind-table.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { Label, Register } from '../operands.ts';
import type { ConstantId, DictionaryId, FunctionId } from '../table-ids.ts';
import {
  type DictionaryItem,
  type InstanceOperand,
  isSlot,
  type SlotRead,
} from '../tables/dictionaries.ts';
import { callInstructions } from './calls.ts';
import { controlInstructions } from './control.ts';
import { dataInstructions } from './data.ts';
import { lifetimeInstructions } from './lifetimes.ts';
import { type Place, placeInstructions } from './places.ts';
import { suspensionInstructions } from './suspension.ts';

export const instruction = z.discriminatedUnion('kind', [
  ...dataInstructions,
  ...placeInstructions,
  ...controlInstructions,
  ...callInstructions,
  ...suspensionInstructions,
  ...lifetimeInstructions,
]);

export type Instruction = z.output<typeof instruction>;

type InstructionKind = Instruction['kind'];

/** One kind of instruction. */
export type InstructionOf<Kind extends InstructionKind> = Extract<Instruction, { kind: Kind }>;

/**
 * Everything an instruction refers to, by table; `read` are every register it reads, a slot read's
 * pass counter among them, `written` those it writes, `moved` those of `read` whose holder it
 * takes, which the ownership verifier and every backend read here.
 */
export interface Operands {
  readonly read: readonly Register[];
  readonly written: readonly Register[];
  readonly moved: readonly Register[];
  readonly labels: readonly Label[];
  readonly functions: readonly FunctionId[];
  readonly constants: readonly ConstantId[];
  readonly dictionaries: readonly DictionaryId[];
  /** The slots of the running entry's dictionary it reads, each with the item kind it expects. */
  readonly slots: readonly SlotUse[];
  /** The instances it calls; `functions`, `dictionaries` and `slots` list what they refer to. */
  readonly called: readonly InstanceOperand[];
  /** The instances it names as a function value without calling them, a closure's; listed alike. */
  readonly named: readonly InstanceOperand[];
  /** Whether it may call a function value no operand names: a value call's, or a rebound call's. */
  readonly callsValue: boolean;
}

type DictionaryItemKind = DictionaryItem['kind'];

/**
 * A slot an instruction reads, and the kind of item it expects there (tables/dictionaries.ts); of
 * a `passes` item, the pass the register `pass` counts.
 */
export interface SlotUse {
  readonly slot: number;
  readonly kind: Exclude<DictionaryItemKind, 'passes'>;
  readonly pass: Register | undefined;
}

/** What `operand`, read where an item of `kind` is expected, reads of the dictionary. */
function slotUse<Fixed>(operand: Fixed | SlotRead | undefined, kind: SlotUse['kind']): SlotUse[] {
  return isSlot(operand) ? [{ slot: operand.slot, kind, pass: operand.pass }] : [];
}

/** What the steps of `place` read of the dictionary: the fields read from a slot. */
function placeUse(place: Place): Partial<Operands> {
  return {
    slots: place.path.flatMap((step) =>
      step.kind === 'field' ? slotUse(step.field, 'field') : [],
    ),
  };
}

/** What a kind of instruction lists itself; what its instance operands refer to is derived. */
type ListedOperands = Partial<Omit<Operands, 'functions' | 'dictionaries'>>;

const operandTable: Handlers<undefined, Instruction, [], ListedOperands> = {
  constant: (_, i) =>
    isSlot(i.constant)
      ? { written: [i.dst], slots: slotUse(i.constant, 'constant') }
      : { written: [i.dst], constants: [i.constant] },
  move: (_, i) => ({ written: [i.dst], read: [i.src], moved: [i.src] }),
  copy: (_, i) => ({ written: [i.dst], read: [i.src] }),
  tuple: (_, i) => ({ written: [i.dst], read: i.elements, moved: i.elements }),
  struct: (_, i) => ({
    written: [i.dst],
    read: i.fields,
    moved: i.fields,
    slots: slotUse(i.type, 'type'),
  }),
  blankStruct: (_, i) => ({ written: [i.dst], slots: slotUse(i.type, 'type') }),
  variant: (_, i) => ({
    written: [i.dst],
    read: i.fields,
    moved: i.fields,
    slots: [...slotUse(i.type, 'type'), ...slotUse(i.variant, 'variant')],
  }),
  intoUnion: (_, i) => ({
    written: [i.dst],
    read: [i.src],
    moved: [i.src],
    slots: [...slotUse(i.type, 'type'), ...slotUse(i.placement, 'placement')],
  }),
  literalOf: (_, i) => ({ written: [i.dst], read: [i.src] }),
  // A spread is read for its items, which the array holds anew.
  array: (_, i) => ({
    written: [i.dst],
    read: i.elements.map((element) => element.value),
    moved: i.elements.filter((element) => !element.spread).map((element) => element.value),
  }),
  map: (_, i) => ({
    written: [i.dst],
    read: i.entries.flatMap((entry) =>
      entry.kind === 'entry' ? [entry.key, entry.value] : [entry.value],
    ),
    moved: i.entries.flatMap((entry) => (entry.kind === 'entry' ? [entry.key, entry.value] : [])),
  }),
  append: (_, i) => ({
    written: [i.dst],
    read: [i.collection, i.item],
    moved: [i.collection, i.item],
  }),
  appendEntry: (_, i) => ({
    written: [i.dst],
    read: [i.collection, i.key, i.value],
    moved: [i.collection, i.key, i.value],
  }),
  closure: (_, i) => ({
    written: [i.dst],
    read: i.captures,
    moved: i.captures,
    named: [i.instance],
  }),
  currentClosure: (_, i) => ({ written: [i.dst] }),
  tupleItem: (_, i) => ({ written: [i.dst], read: [i.src] }),
  structField: (_, i) => ({ written: [i.dst], read: [i.src], slots: slotUse(i.field, 'field') }),
  variantField: (_, i) => ({ written: [i.dst], read: [i.src] }),
  equal: (_, i) => ({ written: [i.dst], read: [i.left, i.right] }),
  not: (_, i) => ({ written: [i.dst], read: [i.src] }),
  order: (_, i) => ({ written: [i.dst], read: [i.comparison] }),
  primitive: (_, i) => ({ written: [i.dst], read: i.operands }),
  newCell: (_, i) => ({
    written: [i.dst],
    read: [i.value],
    moved: [i.value],
    slots: slotUse(i.type, 'type'),
  }),
  load: (_, i) => ({ written: [i.dst], read: placeReads(i.place), ...placeUse(i.place) }),
  store: (_, i) => ({
    read: [...placeReads(i.place), i.value],
    moved: [i.value],
    ...placeUse(i.place),
  }),
  reference: (_, i) => ({ written: [i.dst], read: placeReads(i.place), ...placeUse(i.place) }),
  lend: (_, i) => ({ written: [i.into], read: placeReads(i.place), ...placeUse(i.place) }),
  endLend: (_, i) => ({ read: [i.reference] }),
  transient: (_, i) => ({ written: [i.dst], labels: [i.target] }),
  contextConstant: (_, i) => ({ written: [i.dst], labels: [i.target] }),
  makeContextConstant: (_, i) => ({ read: [i.value] }),
  jump: (_, i) => ({ labels: [i.target] }),
  branch: (_, i) => ({ read: [i.condition], labels: [i.whenTrue, i.whenFalse] }),
  switch: (_, i) => ({
    read: [i.value],
    labels: [...i.targets, ...(i.otherwise === undefined ? [] : [i.otherwise])],
    slots: slotUse(i.order, 'targets'),
  }),
  return: (_, i) => ({ read: [i.value, ...i.releasing], moved: [i.value] }),
  unreachable: () => ({}),
  call: (_, i) => ({
    written: [i.dst],
    read: [
      ...(i.callee.kind === 'value' ? [i.callee.register] : []),
      ...i.arguments.flatMap((argument) => {
        switch (argument.kind) {
          case 'omitted':
            return [];
          case 'value':
          case 'handed':
            return [argument.register];
          case 'whenGiven':
            return [argument.condition, argument.register];
          default: {
            const unhandled: never = argument;
            return unreachable(`Unknown call argument ${String(unhandled)}.`);
          }
        }
      }),
    ],
    moved: i.arguments.flatMap((argument) =>
      argument.kind === 'handed' ? [argument.register] : [],
    ),
    ...(i.callee.kind === 'value' ? { callsValue: true } : { called: [i.callee] }),
  }),
  currentCall: (_, i) => ({ written: [i.dst] }),
  given: (_, i) => ({ read: [i.parameter], labels: [i.target] }),
  // It hands the call over to the function a test bound in its stead (calls.ts), a value.
  rebound: (_, i) => ({
    read: i.arguments,
    written: [i.dst],
    labels: [i.landing],
    callsValue: true,
  }),
  park: (_, i) => ({ written: [i.dst], labels: [i.stop] }),
  stopped: () => ({}),
  letGo: (_, i) => ({ read: i.registers }),
};

/** What an instance operand refers to: an entry, a dictionary, or a slot naming an instance. */
function instanceUse(operand: InstanceOperand): Partial<Operands> {
  switch (operand.kind) {
    case 'entry':
      return { functions: [operand.function] };
    case 'instance':
      return { dictionaries: [operand.dictionary] };
    case 'own':
      return {};
    case 'slot':
      return { slots: slotUse(operand, 'instance') };
    default: {
      const unhandled: never = operand;
      return unhandled;
    }
  }
}

/** What an instruction refers to, by table. */
export function operandsOf(subject: Instruction): Operands {
  const found = handlerOf(operandTable, subject)(undefined, subject);
  const called = found.called ?? [];
  const named = found.named ?? [];
  const instances = [...called, ...named].map(instanceUse);
  const slots = [...(found.slots ?? []), ...instances.flatMap((use) => use.slots ?? [])];
  // A slot read by pass reads its counter, a register like any other the instruction reads.
  const counters = slots.flatMap(({ pass }) => (pass === undefined ? [] : [pass]));
  return {
    read: [...(found.read ?? []), ...counters],
    written: found.written ?? [],
    moved: found.moved ?? [],
    labels: found.labels ?? [],
    functions: instances.flatMap((use) => use.functions ?? []),
    constants: found.constants ?? [],
    dictionaries: instances.flatMap((use) => use.dictionaries ?? []),
    slots,
    called,
    named,
    callsValue: found.callsValue ?? false,
  };
}

/** The registers a place reads: its root's, and each element step's key. */
function placeReads(place: Place): readonly Register[] {
  return [
    place.root.register,
    ...place.path.flatMap((step) => (step.kind === 'element' ? [step.key] : [])),
  ];
}

/** Where control goes from `subject`, at `pc`: its labels, and on to the next unless it ends a block. */
export function successorsOf(subject: Instruction, pc: number): readonly number[] {
  const { labels } = operandsOf(subject);
  return endsBlock(subject) ? labels : [pc + 1, ...labels];
}

/** Whether control never goes on from `subject` to the instruction after it. */
export function endsBlock(subject: Instruction): boolean {
  switch (subject.kind) {
    case 'jump':
    case 'branch':
    case 'switch':
    case 'return':
    case 'stopped':
    case 'unreachable':
      return true;
    default:
      return false;
  }
}

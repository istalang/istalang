/**
 * The function table: every function the program can call, by index (docs/arch/definition.md,
 * "Functions").
 *
 * - **Code or extern.** Calls never tell the two apart (../instructions/calls.ts), so mocks,
 *   traces and records treat host functions and program functions alike. Each kind states only
 *   what applies to it.
 * - **Typed registers.** A code entry lists every register's type: its parameters first, then the
 *   closure's captures, then the rest. A register either owns what it holds or borrows it
 *   (`borrowed`): a parameter, and a part read out of a value another register owns, are borrowed,
 *   so a backend counts no holder for them and no code lets go of them (../instructions/
 *   lifetimes.ts). A parameter whose register owns is one its call hands over (`ownsParameters`),
 *   a `mut` or `esc` one (proposal 25B, rule 3).
 * - **Modes** (proposal 8, Rule 2). A simple entry runs on its caller's execution, never waiting; a
 *   live or ista one runs as an execution of its own, waiting at `park`. Live code waits in memory
 *   and never commits; ista code runs in an instance, every wait committing.
 * - **Defaults are the callee's** (§6.1): a code entry computes each parameter its call left out in
 *   its prologue (`given`), so a call passes those as omitted. An extern computes nothing, so a call
 *   leaving out its defaults calls a code entry computing them, then the extern.
 * - **An extern is its key and signature.** Its native gets every capability the run has, typed by
 *   those it uses (runtime/natives/), and holds what it keeps itself (§5.5), as natives are
 *   written per backend; so binding needs nothing more of it. The instances of a generic extern
 *   share one entry as code instances do, a type they differ in read from the dictionary their call
 *   passes (`signatureType`), so its native is bound once per instance it runs as.
 * - **An ista instance has a fingerprint** (instance-reference.ts): the entry's, or, for an entry
 *   instances share, each one's dictionary's (dictionaries.ts).
 */

import { z } from 'zod';
import { codeModes } from '../../foundation/language/well-known/marks.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import { type InstructionOf, instruction } from '../instructions/instruction.ts';
import { offset, type Register } from '../operands.ts';
import { type FunctionId, functionId, moduleId, type TypeId } from '../table-ids.ts';
import { integer, value } from '../values/on-disk.ts';
import { orSlot, type SlotRead } from './dictionaries.ts';
import { fingerprint } from './instance-reference.ts';
import { type TypeReference, typeReference } from './types.ts';

/** [start, end) offsets into the function's module: the shape of text/Span. */
const span = z.strictObject({ start: offset, end: offset });

/**
 * An instance folded into an entry that no dictionary tells apart from the others there: its key's
 * number (../keys/key-numbers.ts), and its own captures' types, of which the entry's registers state
 * only one member's.
 */
const sharingInstance = z.strictObject({
  key: integer,
  captures: z.array(typeReference),
});

const common = {
  /** Qualified and instantiated, `/std/inbox.send<Verdict>`: for traces, waypoints and messages. */
  name: z.string(),
  module: moduleId,
  span,
  /** Annotation values in source order, such as `@Suite`. */
  annotations: z.array(value),
  /**
   * The entry of least key lowered from the same declaration, lambda or local function, whose
   * closures `==` reads as this one's (§6.4, `bodyOf`); absent on that one.
   */
  body: functionId.optional(),
  /**
   * The instances sharing it beside the one it is keyed as (dictionaries.ts), by which another build
   * finds a function value of it; absent where it is one instance's, or each has a dictionary.
   */
  sharing: z.array(sharingInstance).min(1).optional(),
  /**
   * Set on the language's own machinery, a prelude function no program calls or one it nests: one
   * private to the prelude (`_unwrap`, which `!` calls; the waits `select` and `await` run) or a
   * `dispose`, only ever the runtime's to call (§16). No trace shows its frames, so a panic in it
   * stands where the code calling it does (§12).
   */
  untraced: z.literal(true).optional(),
};

const codeMode = z.enum(codeModes);

const registerEntry = z.strictObject({
  type: typeReference,
  /** Whether the register borrows its values: it holds none of them (§16). */
  borrowed: z.boolean(),
});

export type RegisterEntry = z.output<typeof registerEntry>;

export const codeFunction = z.strictObject({
  kind: z.literal('code'),
  ...common,
  mode: codeMode,
  /** An ista entry's fingerprint (the banner); absent on one instances share. */
  fingerprint: fingerprint.optional(),
  /**
   * Whether a call may leave each parameter out, absent until the prologue computes it: one with a
   * default, or a rest parameter, whose default is empty. A `&` parameter's register is typed as a
   * reference.
   */
  parameters: z.array(z.strictObject({ hasDefault: z.boolean() })),
  /**
   * The names of the captured values a closure of this function carries, in the order it carries
   * them, by which another build of it finds each.
   */
  captures: z.array(z.string()),
  /**
   * Set on a function value widened (§8.1, §6.4): the entry converting the arguments and result
   * of the function value in its first capture, so that a call of it is that function's own call,
   * and a start of it starts that function (§18).
   */
  wrapping: z.literal(true).optional(),
  registers: z.array(registerEntry),
  instructions: z.array(instruction).min(1),
  /** The source each instruction was lowered from, by its position. */
  spans: z.array(span),
});

/**
 * A host or runtime function, bound by `key` to a native: the module and declared signature,
 * `/std/time.at(Time)`, so overloads get distinct keys while every instantiation of a generic extern
 * shares one native (docs/arch/definition.md, "Externs"). An extern constant has no parameters.
 */
/**
 * A type an extern's signature names: a fixed one, or, in an entry the instances of a generic extern
 * share, the type of the instance called, which its dictionary holds at `slot` (a `signatureType`
 * item) where they differ.
 */
const signatureType = orSlot(typeReference);

export type SignatureType = z.output<typeof signatureType>;

const external = z.strictObject({
  kind: z.literal('extern'),
  ...common,
  key: z.string(),
  constant: z.boolean(),
  parameters: z.array(z.strictObject({ type: signatureType })),
  result: signatureType,
  /**
   * For an extern a host implements, the type the host provides as declared, spelled as keys spell
   * types: a function's result, a constant's type. The runtime holds the host to it (§17.2).
   */
  host: z.strictObject({ declaredType: z.string() }).optional(),
});

export const functionDefinition = z.discriminatedUnion('kind', [codeFunction, external]);

export type FunctionDefinition = z.output<typeof functionDefinition>;

export type CodeFunction = Extract<FunctionDefinition, { kind: 'code' }>;

export type ExternFunction = Extract<FunctionDefinition, { kind: 'extern' }>;

/** The code a frame steps through: a code entry's instructions, or a run frame's. */
type FrameCode = Pick<CodeFunction, 'instructions'>;

/** Whether a call of `entry` starts an execution of its own, which may wait: a live or ista one. */
export function startsExecution(entry: CodeFunction): boolean {
  return entry.mode !== 'simple';
}

const ownedParameters = new WeakMap<FunctionDefinition, readonly boolean[]>();

/**
 * Which of `entry`'s parameters it owns, each a value its call hands over (../instructions/
 * calls.ts): a code entry's whose register owns; an extern's native holds what it keeps itself,
 * so it borrows each. Memoized, the entry being immutable.
 */
export function ownsParameters(entry: FunctionDefinition): readonly boolean[] {
  return memo(ownedParameters, entry, () =>
    entry.kind === 'code'
      ? entry.parameters.map((_, index) => entry.registers[index]?.borrowed === false)
      : entry.parameters.map(() => false),
  );
}

/** The types of what a closure of `entry` carries, in order: none for an extern's, or no entry's. */
export function capturedTypes(
  entry:
    | Pick<CodeFunction, 'kind' | 'parameters' | 'captures' | 'registers'>
    | Pick<ExternFunction, 'kind'>
    | undefined,
): TypeReference[] {
  if (entry?.kind !== 'code') {
    return [];
  }
  const { parameters, captures, registers } = entry;
  const first = parameters.length;
  return registers.slice(first, first + captures.length).map(({ type }) => type);
}

const transientKeys = new WeakMap<FrameCode, ReadonlyMap<Register, string>>();

/**
 * `entry`'s transients (spec §7.1): the registers of the cells its `transient` instructions share,
 * each with the key it is shared by. Memoized, the entry being immutable.
 */
export function transientKeysOf(entry: FrameCode): ReadonlyMap<Register, string> {
  return memo(
    transientKeys,
    entry,
    () =>
      new Map(
        entry.instructions.flatMap((each) =>
          each.kind === 'transient' ? [[each.dst, each.key] as const] : [],
        ),
      ),
  );
}

const lendRegisters = new WeakMap<FrameCode, ReadonlySet<Register>>();

/**
 * The registers `entry`'s `lend` instructions write, each its lend's reference while it runs
 * (docs/arch/definition.md, "Places"). Memoized, the entry being immutable.
 */
export function lendRegistersOf(entry: FrameCode): ReadonlySet<Register> {
  return memo(
    lendRegisters,
    entry,
    () => new Set(entry.instructions.flatMap((each) => (each.kind === 'lend' ? [each.into] : []))),
  );
}

/**
 * Which body entry `index` of `functions` runs, as `==` tells closures apart (§6.4): one per
 * declaration, lambda or local function, however many instances lowering made of it.
 */
export function bodyOf(
  functions: readonly Pick<FunctionDefinition, 'body'>[],
  index: FunctionId,
): FunctionId {
  return functions[index]?.body ?? index;
}

/**
 * An instruction building a struct (a blank one too), a variant (`intoUnion` one too) or a cell in
 * `dst`, its type read from `type` if shared.
 */
export type Building = InstructionOf<
  'struct' | 'blankStruct' | 'variant' | 'intoUnion' | 'newCell'
>;

/**
 * The named type `building` builds a value of: the slot it reads in a shared entry, else its
 * register's type; undefined where that names no entry.
 */
export function builtTypeOf(
  entry: Pick<CodeFunction, 'registers'>,
  { dst, type }: Building,
): TypeId | SlotRead | undefined {
  if (type !== undefined) {
    return type;
  }
  const held = entry.registers[dst]?.type;
  return held?.kind === 'named' ? held.type : undefined;
}

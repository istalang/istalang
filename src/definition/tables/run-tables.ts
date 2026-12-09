/**
 * The tables a run reads of a program (docs/arch/definition.md, "Run tables"): the Definition
 * without what its compiled code holds already, constants, dictionaries, extern signatures and
 * plain entries' code, or what only lowering, validation and traces read, keys, names and sources.
 * A built module embeds them, so a browser receives only what its run reads; a host in process
 * runs its Definition's.
 *
 * - **A frame is code the run steps through:** an entry that starts an execution keeps its
 *   registers and instructions, which the run makes its frame record from, parks and snapshots;
 *   a plain entry is its compiled function alone, whose arity the code states
 *   (codegen/calling-convention.ts `plainArityOf`).
 * - **A start states how many arguments it takes,** which a host is held to before anything runs.
 * - **A type is its facts** (types.ts `runType`): a run reads no entry's name and no field's
 *   annotations.
 * - Derived from a Definition alone (`runTablesOf`), memoized by it, never stored beside it; its
 *   text, embedded in a built module, is the program's identity there, as a Definition's bytes are
 *   in a store. It is JSON, not the Definition's binary format: a module goes to a browser
 *   compressed, and JSON's repeated keys compress where binary as base64 text does not.
 */

import { z } from 'zod';
import { memo } from '../../foundation/structures/memo/index.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { KeyedDefinition } from '../definition.ts';
import { contentHash } from '../formats/binary-format.ts';
import { defineFormat } from '../formats/format.ts';
import { functionId, moduleId } from '../table-ids.ts';
import {
  type CodeFunction,
  codeFunction,
  type FunctionDefinition,
  startsExecution,
} from './functions.ts';
import { type Definition, sourceModule, start, tables } from './index.ts';
import { type Field, type RunType, runType, type TypeDefinition } from './types.ts';

const frame = codeFunction
  .pick({ parameters: true, captures: true, registers: true, instructions: true })
  .extend({ mode: codeFunction.shape.mode.exclude(['simple']) });

/** What the run steps through of an entry that starts an execution. */
export type RunFrame = z.output<typeof frame>;

const common = {
  /** The entry `==` reads its closures as (tables/functions.ts `bodyOf`); absent on that one. */
  body: functionId.optional(),
};

const runCode = z.strictObject({
  kind: z.literal('code'),
  ...common,
  module: moduleId,
  /** Set on a function value widened (tables/functions.ts). */
  wrapping: z.literal(true).optional(),
  /** Its frame, where a call of it starts an execution; absent on a plain entry. */
  frame: frame.optional(),
});

const runExtern = z.strictObject({ kind: z.literal('extern'), ...common, key: z.string() });

const runFunction = z.discriminatedUnion('kind', [runCode, runExtern]);

type RunFunction = z.output<typeof runFunction>;

const runTables = z.strictObject({
  modules: z.array(sourceModule.pick({ id: true })),
  types: z.array(runType),
  functions: z.array(runFunction),
  starts: z.array(start.extend({ arity: z.int().nonnegative() })),
  purpose: tables.shape.purpose,
});

/** What a run reads of a program. */
export type RunTables = z.output<typeof runTables>;

/** The frame of entry `index` of `program`, an async code entry's; undefined for any other. */
export function frameOf(
  program: Pick<RunTables, 'functions'>,
  index: number,
): RunFrame | undefined {
  const entry = program.functions[index];
  return entry?.kind === 'code' ? entry.frame : undefined;
}

/** Run tables and the hash their bytes are keyed by: the program's identity. */
export interface KeyedTables {
  readonly tables: RunTables;
  readonly hash: string;
}

const projections = new WeakMap<Definition, RunTables>();

/** The tables a run of `keyed`'s Definition reads, known by its hash. */
export function keyedTablesOf({ definition, hash }: KeyedDefinition): KeyedTables {
  return { tables: runTablesOf(definition), hash };
}

/** The tables a run of `definition` reads. */
export function runTablesOf(definition: Definition): RunTables {
  return memo(projections, definition, () => ({
    modules: definition.modules.map(({ id }) => ({ id })),
    types: definition.types.map(runTypeOf),
    functions: definition.functions.map(runFunctionOf),
    starts: definition.starts.map((each) => ({
      ...each,
      arity: arityOf(definition.functions[each.function]),
    })),
    purpose: definition.purpose,
  }));
}

function runTypeOf({ name: _label, ...entry }: TypeDefinition): RunType {
  switch (entry.kind) {
    case 'struct':
      return { ...entry, fields: entry.fields.map(runFieldOf) };
    case 'enum':
      return {
        ...entry,
        variants: entry.variants.map((variant) => ({
          ...variant,
          fields: variant.fields.map(runFieldOf),
        })),
      };
    default:
      return entry;
  }
}

function runFieldOf({ name, type }: Field): Pick<Field, 'name' | 'type'> {
  return { name, type };
}

function runFunctionOf(entry: FunctionDefinition): RunFunction {
  const body = entry.body === undefined ? {} : { body: entry.body };
  if (entry.kind === 'extern') {
    return { kind: 'extern', ...body, key: entry.key };
  }
  return {
    kind: 'code',
    ...body,
    module: entry.module,
    ...(entry.wrapping === undefined ? {} : { wrapping: entry.wrapping }),
    ...(startsExecution(entry) ? { frame: projectedFrame(entry) } : {}),
  };
}

function projectedFrame({
  mode,
  parameters,
  captures,
  registers,
  instructions,
}: CodeFunction): RunFrame {
  return mode === 'simple'
    ? unreachable('A plain entry has no frame.')
    : { mode, parameters, captures, registers, instructions };
}

function arityOf(entry: FunctionDefinition | undefined): number {
  return entry?.kind === 'code'
    ? entry.parameters.length
    : unreachable('A start runs no code entry, which validation refuses.');
}

const runTablesFormat = defineFormat('istalang-run-tables', 2, runTables);

/** Where the hash ends in embedded run tables' text, their text following. */
const embeddedSeparator = ':';

/** The text a built module embeds `program`'s tables as, the toolchain's own: hash and text. */
export function embeddedText(program: RunTables): string {
  const text = runTablesFormat.write(program);
  return `${contentHash(new TextEncoder().encode(text))}${embeddedSeparator}${text}`;
}

/** The run tables a built module embedded as `text`, the toolchain's own: decoded alone. */
export function embeddedTables(text: string): KeyedTables {
  const separator = text.indexOf(embeddedSeparator);
  return {
    tables: runTablesFormat.read(text.slice(separator + 1)),
    hash: text.slice(0, separator),
  };
}

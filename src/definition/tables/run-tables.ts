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
 * - Derived from a Definition alone (`runTablesOf`), memoized by it, never stored beside it; its
 *   bytes, embedded in a built module, are the program's identity there, as a Definition's are in a
 *   store.
 */

import { z } from 'zod';
import { memo } from '../../foundation/structures/memo/index.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { base64Of, bytesOfBase64 } from '../../foundation/text/base64.ts';
import type { KeyedDefinition } from '../definition.ts';
import { contentHash, defineBinaryFormat } from '../formats/binary-format.ts';
import { functionId, moduleId } from '../table-ids.ts';
import {
  type CodeFunction,
  codeFunction,
  type FunctionDefinition,
  startsExecution,
} from './functions.ts';
import { type Definition, sourceModule, start, tables } from './index.ts';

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
  types: tables.shape.types,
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
    types: definition.types,
    functions: definition.functions.map(runFunctionOf),
    starts: definition.starts.map((each) => ({
      ...each,
      arity: arityOf(definition.functions[each.function]),
    })),
    purpose: definition.purpose,
  }));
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

const runTablesFormat = defineBinaryFormat('istalang-run-tables', 1, runTables);

/** Where the hash ends in embedded run tables' text, their bytes following. */
const embeddedSeparator = ':';

/** The text a built module embeds `program`'s tables as, the toolchain's own: hash and bytes. */
export function embeddedText(program: RunTables): string {
  const bytes = runTablesFormat.write(program);
  return `${contentHash(bytes)}${embeddedSeparator}${base64Of(bytes)}`;
}

/** The run tables a built module embedded as `text`, the toolchain's own: decoded alone. */
export function embeddedTables(text: string): KeyedTables {
  const separator = text.indexOf(embeddedSeparator);
  return {
    tables: runTablesFormat.read(bytesOfBase64(text.slice(separator + 1))),
    hash: text.slice(0, separator),
  };
}

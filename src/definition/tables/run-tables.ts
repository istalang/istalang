/**
 * The tables a run reads of a program (docs/arch/definition.md, "Run tables"): the Definition
 * without what its compiled code holds already, constants, dictionaries, extern signatures and
 * plain entries' code, or what only lowering, validation and traces read, names and sources.
 * Its tables' keys stay (`functionKeys`, `typeKeys`, `dictionaryKeys`): what a snapshot persists
 * by number means what they key, in a program run built as from its Definition.
 * A built module embeds them, so a browser receives only what its run reads; a host in process
 * runs its Definition's.
 *
 * - **A frame is code the run steps through:** an entry that starts an execution keeps its
 *   registers and instructions, which the run makes its frame record from, parks and snapshots;
 *   a plain entry is its compiled function alone, whose arity the code states
 *   (codegen/calling-convention.ts `plainArityOf`).
 * - **A start states how many arguments it takes,** which a host is held to before anything runs.
 * - **A type is its facts** (types.ts `runType`): no entry's name, no field's annotations.
 * - Derived from a Definition alone (`runTablesOf`), memoized by it, never stored beside it.
 * - **Embedded as values, keyed by their text.** A built module holds them as a literal of its
 *   code (`embeddedOf`), which a browser receives compressed and its engine parses with the
 *   module, so a start runs no decoder of its own. The hash of their canonical JSON text is the
 *   program's identity (`keyedTablesOf`), whether a host runs it built or from its Definition, so
 *   a snapshot moves between the two. Being the toolchain's own, they are checked for their format
 *   and version alone (`embeddedTables`).
 */

import { z } from 'zod';
import { memo } from '../../foundation/structures/memo/index.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { contentHash } from '../formats/binary-format.ts';
import { defineFormat, requireEnvelope } from '../formats/format.ts';
import { functionId, moduleId } from '../table-ids.ts';
import {
  type CodeFunction,
  codeFunction,
  type FunctionDefinition,
  ownsParameters,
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
  /**
   * The parameters it owns, whose values its call hands over (tables/functions.ts
   * `ownsParameters`), by position; absent where it owns none.
   */
  owns: z.array(z.int().nonnegative()).min(1).optional(),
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
  functionKeys: tables.shape.functionKeys,
  typeKeys: tables.shape.typeKeys,
  dictionaryKeys: tables.shape.dictionaryKeys,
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

const identities = new WeakMap<RunTables, string>();

/** The tables a run of `definition` reads, known by the program's identity, their hash. */
export function keyedTablesOf({ definition }: { readonly definition: Definition }): KeyedTables {
  const read = runTablesOf(definition);
  return { tables: read, hash: memo(identities, read, () => embeddedOf(read).hash) };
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
    functionKeys: definition.functionKeys,
    typeKeys: definition.typeKeys,
    dictionaryKeys: definition.dictionaryKeys,
  }));
}

function runTypeOf({ name: _entryName, ...entry }: TypeDefinition): RunType {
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

function runFieldOf({ annotations: _lowered, ...field }: Field): Omit<Field, 'annotations'> {
  return field;
}

function runFunctionOf(entry: FunctionDefinition): RunFunction {
  const body = entry.body === undefined ? {} : { body: entry.body };
  if (entry.kind === 'extern') {
    return { kind: 'extern', ...body, key: entry.key };
  }
  const owns = ownsParameters(entry).flatMap((owned, at) => (owned ? [at] : []));
  return {
    kind: 'code',
    ...body,
    module: entry.module,
    ...(entry.wrapping === undefined ? {} : { wrapping: entry.wrapping }),
    ...(startsExecution(entry) ? { frame: projectedFrame(entry) } : {}),
    ...(owns.length === 0 ? {} : { owns }),
  };
}

const ownsNone: readonly number[] = [];

/** The parameters of entry `index` of `program` it owns, by position (`RunFunction.owns`). */
export function ownedParametersOf(
  program: Pick<RunTables, 'functions'>,
  index: number,
): readonly number[] {
  const entry = program.functions[index];
  return (entry?.kind === 'code' ? entry.owns : undefined) ?? ownsNone;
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

/** The run tables' format version, bumped with every change to their shape. */
const runTablesVersion = 7;

const runTablesFormat = defineFormat('istalang-run-tables', runTablesVersion, runTables);

/** Run tables as a built module embeds them: in their format's envelope, with their hash. */
export interface EmbeddedTables extends KeyedTables {
  readonly format: string;
  readonly version: number;
}

/** `program`'s tables as a built module embeds them, hashed over their format's canonical text. */
export function embeddedOf(program: RunTables): EmbeddedTables {
  const { name, version, write } = runTablesFormat;
  const hash = contentHash(new TextEncoder().encode(write(program)));
  return { format: name, version, hash, tables: program };
}

/** The run tables a built module embedded, the toolchain's own: refused only of another format. */
export function embeddedTables({ format, version, ...keyed }: EmbeddedTables): KeyedTables {
  requireEnvelope(runTablesFormat.name, runTablesFormat.version, { format, version });
  return keyed;
}

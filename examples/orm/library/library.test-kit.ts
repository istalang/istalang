/**
 * Programs over the library, for the TypeScript tests that need a database: the text of a test's
 * module, compiled as one of the library's own package, so the externs the host implements are
 * keyed as `host/database.ts` keys them, and run on the runtime the toolchain's own tests use.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll } from 'vitest';
import { loadedSideRunner } from '../../../src/cli/compile-entry.ts';
import { compileProgram, diagnose } from '../../../src/compiler/compile.ts';
import { projectModuleId } from '../../../src/compiler/program/module-ids.ts';
import type { Program } from '../../../src/compiler/program/program.ts';
import { type EncodedDefinition, encodeDefinition } from '../../../src/definition/definition.ts';
import { decodeJson } from '../../../src/definition/formats/codec.ts';
import { isError } from '../../../src/foundation/diagnostics/diagnostic.ts';
import { renderDiagnostics } from '../../../src/foundation/diagnostics/render.ts';
import { unreachable } from '../../../src/foundation/structures/unreachable.ts';
import { lineMapOf } from '../../../src/foundation/text/line-map.ts';
import { loadProjectAfter } from '../../../src/project/project.ts';
import type { StartOptions } from '../../../src/runtime/instance-state.ts';
import {
  startToEnd,
  type TestRuntime,
  testRuntime,
} from '../../../src/runtime/runtime.test-kit.ts';
import { whenFileDone, whenTestDone } from '../../../test/teardowns.ts';
import { databaseExterns } from './host/database.ts';
import type { Driver } from './host/driver.ts';

/** The module a test's program is: its functions are `/pkg/program`'s, its imports the library's. */
const program = projectModuleId('program');

/**
 * What a test's program makes its tables by, written in it: `_created(schema)` gives the transaction that made them, not
 * committed yet. It needs `Schema`, `createTables`, `execute`, `Tx`, `db` and `DbError` imported.
 */
export const created = `
live async fn _created(...schemas: Array<Schema>) -> Result<Tx, DbError>:
  const tx = (await Tx.open(db))?
  for schema in schemas:
    for statement in createTables(schema, db.dialect):
      _ = (await execute(tx.connection.session, statement, []))?
  Ok(tx)
`;

const sideRunner = await loadedSideRunner();

/** The library's package checked last, whose checks the next one starts from: only the test's module differs. */
let checked: Program | undefined;

/** The library's package with `text` as the module of a test's program. */
function loadedWith(text: string): Program {
  checked = loadProjectAfter(checked, import.meta.dirname, [], {
    buffers: [{ id: program, label: 'program.ista', read: () => text }],
    sideRunner,
  }).program;
  return checked;
}

/** The program whose module is `text`, every live function of it one a test may start. */
export function programOf(text: string): EncodedDefinition {
  const loaded = loadedWith(text);
  const compiled = compileProgram(loaded, program, { starts: startsIn(text) });
  if (compiled.kind !== 'compiled') {
    throw new Error(renderDiagnostics(diagnose(loaded), isError).join('\n'));
  }
  return encodeDefinition(compiled.definition);
}

/** The errors of the module `text`, each as the line it stands on and its message. */
export function errorsOf(
  text: string,
): readonly { readonly at: string; readonly message: string }[] {
  const lines = text.split('\n');
  const { source, diagnostics } =
    diagnose(loadedWith(text)).get(program) ?? unreachable('The program is loaded.');
  return diagnostics.filter(isError).map(({ span, message }) => ({
    at: lines[lineMapOf(source).positionAt(span.start).line] ?? '',
    message,
  }));
}

/** The public functions `text` declares that a host may start: every live one. */
function startsIn(text: string): readonly string[] {
  return [...text.matchAll(/^live async fn (?<name>[a-z]\w*)\(/gmu)].flatMap(
    ({ groups }) => groups?.name ?? [],
  );
}

/** A runtime whose programs' `db` is the database of `driver`, any other extern they reach among `options`' own. */
export const runtimeOver = (
  driver: Driver,
  { externs, ...options }: Parameters<typeof testRuntime>[0] = {},
): TestRuntime =>
  testRuntime({ ...options, externs: { ...databaseExterns({ main: driver }), ...externs } });

/** The key a host starts the live function `name` of the test's program by; throws where it has none. */
export function startOf({ definition }: EncodedDefinition, name: string): string {
  const start = definition.starts.find(({ key }) => key.startsWith(`${program}.${name}(`));
  if (start === undefined) {
    throw new Error(`The program has no live function '${name}'.`);
  }
  return start.key;
}

/** What the live function `name` of the test's program gives, read from JSON; throws unless it ends so. */
export async function gives(
  test: TestRuntime,
  encoded: EncodedDefinition,
  name: string,
  options: StartOptions & {
    readonly arguments?: readonly unknown[];
    readonly instance?: string;
  } = {},
): Promise<unknown> {
  const ended = await startToEnd(test, encoded, { ...options, function: startOf(encoded, name) });
  if (ended.kind !== 'finished') {
    throw new Error(`It didn't finish: ${JSON.stringify(ended)}`);
  }
  return decodeJson(ended.outcome);
}

/**
 * Gives what a live function of `encoded` gives, by its name and arguments, on the one database `made` gives a test file,
 * whose tables the program's `create` makes first.
 */
export function startsOn(encoded: EncodedDefinition, made: () => Driver | Promise<Driver>) {
  let driver: Driver;
  let starts = 0;
  const start = (name: string, ...arguments_: unknown[]) => {
    // An instance draws its writes' keys by its name, and one of another start's would find that start's write.
    starts += 1;
    return gives(runtimeOver(driver), encoded, name, {
      arguments: arguments_,
      instance: `start-${starts}`,
    });
  };
  beforeAll(async () => {
    driver = await made();
    whenFileDone(() => driver.close());
    await start('create');
  });
  return start;
}

/** The path of a database in a directory of its own, removed `when` its user is done, a test by default. */
export function databasePath(when: (cleanup: () => void) => void = whenTestDone): string {
  const directory = mkdtempSync(join(tmpdir(), 'orm-'));
  when(() => rmSync(directory, { recursive: true, force: true }));
  return join(directory, 'test.db');
}

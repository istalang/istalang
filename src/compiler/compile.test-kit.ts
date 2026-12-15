/**
 * Whole programs compiled and diagnosed as an app does, for the tests of every phase from the
 * checker on: the runtime runs real programs without anyone writing their instructions by hand,
 * and a test reads one module's diagnostics by its key.
 *
 * A program's checker checks of the std modules only what the program asks of them, as an app's
 * does: checking every std module up front costs seconds per worker, which only a file of hundreds
 * of programs would win back. A program compiled to text is compiled once per test file.
 */

import {
  type EncodedDefinition,
  encodeDefinition,
  requireValid,
} from '../definition/definition.ts';
import type { Definition } from '../definition/tables/index.ts';
import { isError } from '../foundation/diagnostics/diagnostic.ts';
import { memo } from '../foundation/structures/memo/index.ts';
import { lineMapOf } from '../foundation/text/line-map.ts';
import { stdProgramOf } from './binder/bind.test-kit.ts';
import { bindProgram } from './binder/bind.ts';
import { checkProgram } from './checker/check.ts';
import { isCycle } from './checker/rules/lifetimes/lifetimes.test-kit.ts';
import { typeKeys } from './checker/types/identity/type-keys.ts';
import { compileProgram, diagnose, type ModuleDiagnostics, mainOf } from './compile.ts';
import { lower } from './lowering/lower.ts';
import { optimize } from './optimizer/index.ts';
import type { ModuleId } from './program/module-ids.ts';
import { type Files, idOf } from './program/program.test-kit.ts';
import type { Program } from './program/program.ts';
import { nodesUnder } from './syntax/tree/traversal.ts';

/** The original `editedProgramOf` checked last, by its files' key: a test probes one at a time. */
let lastOriginal: { readonly key: string; readonly program: Program } | undefined;

/**
 * `files`, an edit of `original`, as `stdProgramOf` makes them, made as an editor makes an edit:
 * its trees keep the nodes the edit left alike (program.ts), and its checker takes over every
 * result that reads only those (check.ts `checkProgram`). `original`'s own modules are checked
 * once, until another original is asked, so a test probing many edits of one program checks each
 * edit alone.
 */
export function editedProgramOf(files: Files, original: Files): Program {
  const key = filesKey(original);
  if (lastOriginal?.key !== key) {
    const program = stdProgramOf(original);
    const checker = checkProgram(program);
    for (const name of Object.keys(original)) {
      checker.diagnosticsOf(idOf(name));
    }
    lastOriginal = { key, program };
  }
  const program = stdProgramOf(files, lastOriginal.program);
  checkProgram(program, { previous: lastOriginal.program });
  return program;
}

/** One key per set of files, whatever order their names were given in. */
function filesKey(files: Files): string {
  return JSON.stringify(Object.entries(files).sort());
}

/** The Definition of `program` run from module `entry`; throws, listing every diagnostic, when it doesn't compile. */
export function compiledDefinition(program: Program, entry: string): Definition {
  const compilation = compileProgram(program, idOf(entry));
  if (compilation.kind !== 'compiled') {
    const messages = [...diagnose(program).values()].flatMap(({ diagnostics }) =>
      diagnostics.map((diagnostic) => `${diagnostic.code} ${diagnostic.message}`),
    );
    throw new Error(`${entry} doesn't compile (${compilation.kind}): ${messages.join('; ')}`);
  }
  return compilation.definition;
}

const compiledPrograms = new Map<string, EncodedDefinition>();

/** `definition`, the compiler's, encoded as a deploy takes it, once validation holds it to its rules. */
function validEncoded(definition: Definition): EncodedDefinition {
  requireValid(definition);
  return encodeDefinition(definition);
}

/**
 * The encoded Definition of the program rooted at `main`, with every std module, though static
 * lifetimes rejects its cycles (design.md §7): lowering reads no verdict of the rule, so tests run
 * such programs anyway, those the rule over-rejects (docs/work/done/static-lifetimes/findings.md).
 * Throws at any other error.
 */
export function encodedDespiteCycles(main: string): EncodedDefinition {
  const program = stdProgramOf({ main });
  const checker = checkProgram(program);
  const errors = [...diagnose(program).values()].flatMap(({ diagnostics }) =>
    diagnostics.filter((diagnostic) => isError(diagnostic) && !isCycle(diagnostic)),
  );
  const entry = mainOf(program, idOf('main'));
  if (errors.length > 0 || entry === undefined) {
    throw new Error(`main doesn't compile: ${errors.map(({ message }) => message).join('; ')}`);
  }
  return validEncoded(optimize(lower(checker, entry)));
}

const mainDefinitions = new Map<string, Definition>();

/**
 * The Definition of the program rooted at `main`, beside `others`, with every std module, compiled
 * once per test file.
 */
export function mainDefinition(main: string, others: Files = {}): Definition {
  const files = { main, ...others };
  return memo(mainDefinitions, filesKey(files), () =>
    compiledDefinition(stdProgramOf(files), 'main'),
  );
}

/** The encoded Definition of the program rooted at `main`, beside `others`, with every std module. */
export function compiledEncoded(main: string, others: Files = {}): EncodedDefinition {
  return memo(compiledPrograms, filesKey({ main, ...others }), () =>
    validEncoded(mainDefinition(main, others)),
  );
}

/** The diagnostics of module `key` of `program`; throws when the program didn't load it. */
export function diagnosedAt(program: Program, key: string): ModuleDiagnostics {
  const result = diagnose(program).get(idOf(key));
  if (result === undefined) {
    throw new Error(`${key} was not loaded`);
  }
  return result;
}

/** The errors `diagnosed` reports, each as a corpus program's header states one (`# error: …`). */
export function errorsAsStated({ source, diagnostics }: ModuleDiagnostics) {
  const lines = lineMapOf(source);
  return diagnostics.filter(isError).map((diagnostic) => {
    const { line, column } = lines.positionAt(diagnostic.span.start);
    return { code: diagnostic.code, line: line + 1, column: column + 1 };
  });
}

/**
 * Numbers the identities of `module`'s names and nodes, its last first, before checking `program`
 * numbers them in its own order: a Definition must not show which was numbered first.
 */
export function numberBackwards(program: Program, module: ModuleId): void {
  const tree = program.modules.get(module)?.tree;
  const bindings = bindProgram(program);
  for (const node of tree === undefined ? [] : nodesUnder(tree, tree.root).toReversed()) {
    const entity = node.kind === 'Identifier' ? bindings.entityOf(module, node) : undefined;
    typeKeys.identityOf(entity ?? node);
  }
}

/** Each diagnostic of `program` by module path, positions aside, as formatting a module moves them. */
export function diagnosticsWithoutPlaces(program: Program) {
  return [...diagnose(program).values()].flatMap(({ source, diagnostics }) =>
    diagnostics.map(({ severity, code, message }) => ({
      path: source.path,
      severity,
      code,
      message,
    })),
  );
}

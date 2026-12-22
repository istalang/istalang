/**
 * The process that checks and tests answers, as `ista check` and `ista test` would, for one base
 * package. The grader starts it (grader.ts).
 *
 * - **It stays up between answers.** The app base links the example app's whole kit, whose check takes
 *   most of a minute; an answer changes only the package's own few modules, so each program takes the
 *   kit's results from the base's (`checkProgram`'s `previous`, as an editor does), in about a second.
 * - **It is a process of its own** because an answer may never end, and only a process can be stopped.
 */

/**
 * The process that checks and tests answers, as `ista check` and `ista test` would, for one base
 * package. The grader starts it (grader.ts).
 *
 * - **It stays up between answers.** The app base links the example app's whole kit, whose check takes
 *   most of a minute; an answer changes only the package's own few modules, so each program takes the
 *   kit's results from the base's (`checkProgram`'s `previous`, as an editor does), in about a second.
 * - **It is a process of its own** because an answer may never end, and only a process can be stopped.
 */

import process, { exit } from 'node:process';
import { reportDiagnostics } from '../../../src/cli/report.ts';
import { checkProgram } from '../../../src/compiler/checker/check.ts';
import { compileTests, diagnose } from '../../../src/compiler/compile.ts';
import type { Program } from '../../../src/compiler/program/program.ts';
import { encodeDefinition } from '../../../src/definition/definition.ts';
import { isError } from '../../../src/foundation/diagnostics/diagnostic.ts';
import { loadProject } from '../../../src/project/project.ts';
import { findProjectSources } from '../../../src/project/sources.ts';
import { realTime } from '../../../src/runtime/clock.ts';
import { runTests } from '../../../src/runtime/testing/run-tests.ts';
import { stdNatives } from '../../../src/stdlib/natives.ts';
import type { Checked, Request, Response, Tested } from './protocol.ts';

/** How long one test may run, in milliseconds: real time, on a machine that may be busy. */
const testLimit = 60_000n;

const [baseFolder = ''] = process.argv.slice(2);
const base = loadProject(baseFolder, findProjectSources(baseFolder)).program;
const baseChecked = checked(base);
if (baseChecked.errors.length > 0) {
  process.stderr.write(baseChecked.output);
  exit(1);
}

process.on('message', async (request: Request) => {
  say(await answered(request));
});
say({ kind: 'ready' });

function say(response: Response): void {
  process.send?.(response);
}

async function answered(request: Request): Promise<Response> {
  return request.kind === 'check'
    ? { kind: 'checked', checked: checked(programOf(request.folder)) }
    : { kind: 'tested', tested: await tested(programOf(request.folder, request.modules)) };
}

/** The program of `modules` of the package in `folder`, or of every one, checked over the base's. */
function programOf(folder: string, modules = findProjectSources(folder)): Program {
  const { program } = loadProject(folder, modules, { previous: base });
  checkProgram(program, { previous: base });
  return program;
}

function checked(program: Program): Checked {
  const results = diagnose(program);
  let output = '';
  reportDiagnostics(results, (text) => {
    output += text;
  });
  const errors = [...results.values()]
    .flatMap(({ diagnostics }) => diagnostics)
    .filter(isError)
    .map(({ code, message }) => ({ code, message }));
  return { output, errors };
}

async function tested(program: Program): Promise<Tested> {
  const compiled = compileTests(program);
  if (compiled.kind !== 'compiled') {
    return compiled.kind === 'noTests'
      ? { kind: 'noTests' }
      : { kind: 'refused', output: checked(program).output };
  }
  let passed = 0;
  const failed: { title: string; message: string }[] = [];
  for await (const { title, outcome } of runTests(encodeDefinition(compiled.definition), {
    natives: stdNatives,
    clock: realTime,
    timeout: testLimit,
  })) {
    if (outcome.kind === 'failed') {
      failed.push({ title, message: outcome.message });
    } else if (outcome.kind === 'passed') {
      passed += 1;
    }
  }
  return { kind: 'ran', passed, failed };
}

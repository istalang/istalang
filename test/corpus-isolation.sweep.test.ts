/**
 * A module reports what its own program loads, never what an unrelated module of its project
 * declares: every corpus program, diagnosed inside one project of every corpus module, as an editor
 * or `ista check` there diagnoses it, reports the errors its header states, which it reports alone
 * (src/compiler/compile.test.ts).
 *
 * The project is checked whole once, which is long-limit work.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { errorsAsStated } from '../src/compiler/compile.test-kit.ts';
import { diagnose, type ModuleDiagnostics } from '../src/compiler/compile.ts';
import type { ModuleId } from '../src/compiler/program/module-ids.ts';
import { idOf, programOf } from '../src/compiler/program/program.test-kit.ts';
import { stdEnvironment } from '../src/stdlib/stdlib-loader.ts';
import { corpusFiles, invalidPrograms, runPrograms } from './corpus/programs.ts';
import { slowTestTimeout } from './timeouts.ts';

const stating = [...invalidPrograms, ...runPrograms.map((program) => ({ ...program, errors: [] }))];

describe('a corpus program inside the project of every corpus module', () => {
  let project: ReadonlyMap<ModuleId, ModuleDiagnostics> = new Map();
  beforeAll(() => {
    const files = Object.fromEntries(corpusFiles.map(({ name, text }) => [name, text]));
    project = diagnose(programOf(files, { ...stdEnvironment(), roots: Object.keys(files) }));
  }, slowTestTimeout);

  it.each(stating)('$name reports the errors it states', ({ name, errors }) => {
    const diagnosed = project.get(idOf(name));
    expect(diagnosed === undefined ? undefined : errorsAsStated(diagnosed)).toEqual(errors);
  });
});

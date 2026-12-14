/**
 * FormBuilder's sample forms built for release (`ista build --release`, as `npm run build:forms`
 * builds them, minified) run as their debug builds do: the same host events and sources give the
 * same outcome. A release build rewrites the module's code (names mangled, dictionaries and
 * constants left out of the run tables' reach), so a form whose closures, generics or traits run
 * through an entry the rewrite broke fails here, in the toolchain's own suite, rather than in the
 * app's.
 *
 * - The forms are the broadest programs in the repository: closures in every entry kind, generic
 *   instances and trait dictionaries, which a small program in `ista build`'s test doesn't reach.
 * - It is a sweep (it costs seconds a form), which `npm run verify` runs. Each form is compiled once, in this process, and written both ways (`builtModule`,
 *   `releaseModule`), so the cost is one compile per form.
 * - Each form runs its demo's `main`, which serves the scripted events and validates (the
 *   outcome examples.test.ts holds exactly), so the test compares builds and holds no value.
 * - The module is written inside the package, so it imports `istalang/live` as this checkout's
 *   own, never a linked install's.
 */

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execPath } from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { builtModule, releaseModule } from '../src/codegen/build/built-module.ts';
import { compileProgram } from '../src/compiler/compile.ts';
import { loadProject } from '../src/project/project.ts';
import { distRoot } from './built-modules.test-kit.ts';
import { formBuilder, sampleForm, sampleForms } from './form-builder.ts';
import { slowTestTimeout } from './timeouts.ts';

/** An outcome that is a finished run's text, JSON-quoted, not an error's report. */
const finished = /^"/u;

const outputs = mkdtempSync(fileURLToPath(new URL('release-forms-', distRoot)));
afterAll(() => {
  rmSync(outputs, { recursive: true, force: true });
});

/** How the module at `module` ends when started with the externs `host` default-exports. */
function outcome(module: string, host: string): string {
  const script = `
    const { default: program } = await import(${JSON.stringify(pathToFileURL(module).href)});
    const { default: externs } = await import(${JSON.stringify(pathToFileURL(`${formBuilder}${host}`).href)});
    const ended = await program.start({ externs });
    console.log(JSON.stringify(ended.kind === 'finished' ? ended.text : ended));
  `;
  const run = spawnSync(execPath, ['--input-type=module', '--eval', script], { encoding: 'utf8' });
  return run.stdout.trim() || run.stderr;
}

describe('a FormBuilder form built for release', () => {
  it.each(sampleForms().map(({ name }) => name))(
    '%s ends as its debug build does',
    { timeout: slowTestTimeout },
    (name) => {
      const { demo, host } = sampleForm(name);
      const { program, named } = loadProject(formBuilder, [demo], { root: formBuilder });
      const [root] = named;
      const compiled = root === undefined ? undefined : compileProgram(program, root);
      if (compiled?.kind !== 'compiled') {
        throw new Error(`${demo} doesn't compile: ${compiled?.kind}`);
      }
      const written = (kind: string, text: string) => {
        const out = join(outputs, `${name}-${kind}.mjs`);
        writeFileSync(out, text);
        return out;
      };
      const expected = outcome(written('debug', builtModule(compiled.definition)), host);
      expect(expected).toMatch(finished);
      expect(outcome(written('release', releaseModule(compiled.definition)), host)).toBe(expected);
    },
  );
});

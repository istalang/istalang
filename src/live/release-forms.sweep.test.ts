/**
 * FormBuilder's sample forms built for release (`ista build --release`, as
 * `npm run FormBuilder:prepare` builds them, minified) run as their debug builds do: the same host
 * events and sources give the same outcome. A release build rewrites the module's code (names
 * mangled, dictionaries and constants left out of the run tables' reach), so a form whose closures,
 * generics or traits run through an entry the rewrite broke fails here, in the toolchain's own
 * suite, rather than in the app's.
 *
 * - The forms are the broadest programs in the repository: closures in every entry kind, generic
 *   instances and trait dictionaries, which a small program in `ista build`'s test doesn't reach.
 * - A sweep (seconds a form), which `npm run verify` runs: each form is compiled once and written
 *   both ways (`builtModule`, `releaseModule`).
 * - Each form runs its demo's `main`, which serves the scripted events and validates (the outcome
 *   test/examples/form-builder.slow.test.ts holds exactly), so the test compares builds and holds no value.
 * - A demo's host consumes its scripted events, so each build gets a host module of its own.
 */

import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { formBuilder, sampleForm, sampleForms } from '../../test/form-builder.ts';
import { longTestTimeout } from '../../test/timeouts.ts';
import { builtModule, releaseModule } from '../codegen/build/built-module.ts';
import { compileProgram } from '../compiler/compile.ts';
import { loadProject } from '../project/project.ts';
import { testSideRunner } from '../runtime/host/side-program.test-kit.ts';
import { endedAs } from './built-program.test-kit.ts';
import type { LiveStart } from './program.ts';

/** The externs the host module at `host` default-exports, a fresh instance of it for `build`. */
async function hostExterns(host: string, build: string): Promise<LiveStart['externs']> {
  const url = `${pathToFileURL(`${formBuilder}${host}`).href}?${build}`;
  return ((await import(url)) as { readonly default: LiveStart['externs'] }).default;
}

/** An outcome that is a finished run's text, a JSON value, not how a failed run ended. */
const finished = /^[[{"]/u;

describe('a FormBuilder form built for release', () => {
  it.each(sampleForms().map(({ name }) => name))(
    '%s ends as its debug build does',
    { timeout: longTestTimeout },
    async (name) => {
      const { demo, host } = sampleForm(name);
      const { program, named } = loadProject(formBuilder, [demo], {
        sideRunner: testSideRunner,
        root: formBuilder,
      });
      const root = named[0]?.id;
      const compiled = root === undefined ? undefined : compileProgram(program, root);
      if (compiled?.kind !== 'compiled') {
        throw new Error(`${demo} doesn't compile: ${compiled?.kind}`);
      }
      const debug = await endedAs(
        builtModule(compiled.definition),
        await hostExterns(host, 'debug'),
      );
      expect(debug).toMatch(finished);
      const release = await endedAs(
        releaseModule(compiled.definition),
        await hostExterns(host, 'release'),
      );
      expect(release).toBe(debug);
    },
  );
});

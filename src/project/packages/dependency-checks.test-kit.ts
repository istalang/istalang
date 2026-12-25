/** What a check and a build of a package report, given the code of a dependency it uses. */

import { join } from 'node:path';
import { compileProgram, diagnose } from '../../compiler/compile.ts';
import type { ProgramDiagnostics } from '../../compiler/module-diagnostics.ts';
import { isError } from '../../foundation/diagnostics/diagnostic.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { testSideRunner } from '../../runtime/host/side-program.test-kit.ts';
import type { StdSources } from '../../stdlib/stdlib-loader.ts';
import { loadProject } from '../project.ts';
import { app, d, forms, project } from './packages.test-kit.ts';

const errorsIn = (diagnostics: ProgramDiagnostics) =>
  [...diagnostics].flatMap(([id, { diagnostics: each }]) =>
    each.filter(isError).map(({ code, span }) => `${id} ${span.start} ${code}`),
  );

/** Loads anew the package whose module `main` may import the dependency's `api` from `/lib/d/api`. */
function loading(api: string, main: string, std?: StdSources) {
  const root = project(app(main), [
    { ...d, links: [], files: { 'api.ista': api } },
    forms('/lib/forms', '1.7.0', 'b'),
  ]);
  return () =>
    loadProject(root, [join(root, 'main.ista')], {
      sideRunner: testSideRunner,
      ...(std === undefined ? {} : { std }),
    });
}

/** The errors a check of that package reports, over the std's sources `std`. */
export function checkedWithDependency(api: string, main: string, std?: StdSources): string[] {
  return errorsIn(diagnose(loading(api, main, std)().program));
}

/** The errors a check, and a build of `starts`, report of that package, each on a program of its own. */
export function reportedWithDependency(
  api: string,
  main: string,
  starts: readonly string[] = ['main'],
): { readonly checked: string[]; readonly built: string[] } {
  const load = loading(api, main);
  const { program, named } = load();
  const entry = named[0]?.id;
  const built = compileProgram(program, entry ?? unreachable('main.ista loads.'), { starts });
  return { checked: errorsIn(diagnose(load().program)), built: errorsIn(built.diagnostics) };
}

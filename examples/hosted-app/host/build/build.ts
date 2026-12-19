/**
 * An app's build, as an executor runs it: one `ista build app.ista --const app --interface …`, the
 * program module and its interface, from which the `app` constant (contract/app.ista `App`) is read,
 * every function in it as its start key. Node reads both from disk (`buildApp`, `loadBuild`); a page
 * bundles them.
 */

import type { LiveProgram } from 'istalang/live';

/** The qualified name of an app's `app` constant: a package's root module is `/pkg/app`. */
const APP_CONSTANT = '/pkg/app.app';

export interface Build {
  readonly program: LiveProgram;
  readonly app: Readonly<Record<string, unknown>>;
}

/** The build of `program` whose interface is `written`. */
export function buildOf(program: LiveProgram, written: unknown): Build {
  const { constants } = (
    written as { readonly body: { readonly constants?: Record<string, { value: unknown }> } }
  ).body;
  const app = constants?.[APP_CONSTANT]?.value;
  if (typeof app !== 'object' || app === null) {
    throw new Error(`The build's interface exports no constant ${APP_CONSTANT}.`);
  }
  return { program, app: app as Build['app'] };
}

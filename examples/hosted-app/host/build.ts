/**
 * An app's build as a host runs it: one `ista build … --const app` of the app's `app.ista`, the
 * program module and its interface, from which the `app` constant (contract/app.ista `App`) is read
 * with every function in it as its start key. A Node host reads both from disk (node.ts), a page
 * bundles them.
 */

import type { LiveProgram } from 'istalang/live';

/** The qualified name of an app's `app` constant: the package's root module is `/pkg/app`. */
const APP_CONSTANT = '/pkg/app.app';

export interface Build {
  readonly program: LiveProgram;
  readonly app: Readonly<Record<string, unknown>>;
}

/** What `ista build --interface` writes, as far as a host reads it. */
interface Interface {
  readonly body: { readonly constants?: Readonly<Record<string, { readonly value: unknown }>> };
}

/** The build of `program` whose interface `written` is. */
export function buildOf(program: LiveProgram, written: unknown): Build {
  const app = (written as Interface).body.constants?.[APP_CONSTANT]?.value;
  if (typeof app !== 'object' || app === null) {
    throw new Error(`The build's interface exports no constant ${APP_CONSTANT}.`);
  }
  return { program, app: app as Build['app'] };
}

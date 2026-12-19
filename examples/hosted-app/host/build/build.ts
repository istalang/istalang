/**
 * An app's build, as an executor runs it: one whole `ista build app.ista`, the program module, whose
 * every start a host may start by its key. Node reads it from disk (on-disk.ts); a page bundles it.
 */

import type { LiveProgram } from 'istalang/live';

export interface Build {
  readonly program: LiveProgram;
}

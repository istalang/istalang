/**
 * Where the package's build is, `dist/`, and its `ista` executable: the one spelling of both, for
 * the tests' kit (built-modules.test-kit.ts), which asks first whether its tier built it, and for a
 * script run by hand on the last build, which no test tier covers.
 */

import { fileURLToPath } from 'node:url';

export const distFolder = new URL('../dist/', import.meta.url);

/** The built `ista` executable's path. */
export const builtCliPath = fileURLToPath(new URL('cli/main.js', distFolder));

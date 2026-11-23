/**
 * Diagnostics specific to a program's environment: module resolution (§13.1) and checking a
 * slash literal through its configured regex engine (§3.1).
 */

import { defineDiagnostics } from '../../foundation/diagnostics/catalog.ts';

export const programDiagnostics = defineDiagnostics('program', {
  unresolvedImport: {
    code: 3000,
    message: (path: string) => `No module is named '${path}'.`,
  },
  ambiguousImport: {
    code: 3001,
    message: (path: string, modules: readonly string[]) =>
      `'${path}' names more than one module: ${modules.join(', ')}.`,
  },
  invalidRegex: {
    code: 3002,
    message: (problem: string) => `Invalid regex literal: ${problem}.`,
  },
});

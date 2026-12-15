/**
 * The diagnostics every corpus module gets, opened in one language server over the corpus
 * project, are what `ista check` reports for it.
 */

import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { conformanceDirectory, conformanceFiles } from '../../../test/conformance/harness/tree.ts';
import { slowTestTimeout } from '../../../test/timeouts.ts';
import { checked, fileUriOf, projectProgram } from './diagnostics.test-kit.ts';
import { connectedClient } from './server.test-kit.ts';

describe('the diagnostics an open document gets', () => {
  it('are what ista check reports for its module, for every corpus module', {
    timeout: slowTestTimeout,
  }, async () => {
    const client = await connectedClient(conformanceDirectory);
    const files = conformanceFiles.map(({ name, text }) => ({
      file: join(conformanceDirectory, name),
      text,
    }));
    const published = Promise.all(files.map(({ file }) => client.nextDiagnostics(fileUriOf(file))));
    await Promise.all(files.map(({ file, text }) => client.open(fileUriOf(file), text)));
    const program = projectProgram(conformanceDirectory);
    expect(await published).toEqual(
      files.map(({ file }) => checked(program, file, conformanceDirectory)),
    );
  });
});

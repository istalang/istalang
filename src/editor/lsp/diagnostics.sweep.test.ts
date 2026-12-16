/**
 * The diagnostics every corpus module gets, opened in one language server over the corpus
 * project, are what `ista check` reports for it. The corpus is the editor sweeps' sample of the
 * conformance tree (corpus-client.test-kit.ts).
 */

import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { corpus } from './corpus-client.test-kit.ts';
import { checked, fileUriOf, projectProgram } from './diagnostics.test-kit.ts';
import { connectedClient } from './server.test-kit.ts';

describe('the diagnostics an open document gets', () => {
  it('are what ista check reports for its module, for every corpus module', {
    timeout: longTestTimeout,
  }, async () => {
    const client = await connectedClient(corpus.directory);
    const files = corpus.files.map(({ name, text }) => ({
      file: join(corpus.directory, name),
      text,
    }));
    const published = Promise.all(files.map(({ file }) => client.nextDiagnostics(fileUriOf(file))));
    await Promise.all(files.map(({ file, text }) => client.open(fileUriOf(file), text)));
    const program = projectProgram(corpus.directory);
    expect(await published).toEqual(
      files.map(({ file }) => checked(program, file, corpus.directory)),
    );
  });
});

/**
 * The diagnostics every corpus module gets once the corpus client opened it are what `ista check`
 * reports for it. The corpus is the editor sweeps' sample of the conformance tree, and its program
 * as `ista check` loads it (corpus-client.test-kit.ts).
 */

import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type CorpusSweep, corpus, corpusProgram } from './corpus-client.test-kit.ts';
import { checked, fileUriOf } from './diagnostics.test-kit.ts';

/** Every corpus module's file, by its name in the corpus. */
const files = corpus.files.map(({ name }) => ({ name, file: join(corpus.directory, name) }));

/** Registers the modules `slice` runs. */
export const diagnosticsSweep: CorpusSweep = (slice, client) => {
  describe('the diagnostics an open document gets', () => {
    it.each(slice.of(files))('are what ista check reports for its module: $name', ({ file }) => {
      expect(client().opened.get(fileUriOf(file))).toEqual(
        checked(corpusProgram, file, corpus.directory),
      );
    });
  });
};

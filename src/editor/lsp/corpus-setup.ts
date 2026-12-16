/**
 * Writes the editor sweeps' corpus project (corpus-client.test-kit.ts) once for the slow project's
 * run, and removes it when the run ends. Every file of every worker reads it, so it outlives them
 * all, and the run is the lifetime whose end has a teardown that runs: a fork worker is stopped
 * with SIGTERM, past its process's exit listeners (test/teardowns.ts).
 */

import type { TestProject } from 'vitest/node';
import { sampledWithImports } from '../../../test/conformance/harness/sample.ts';
import { removedProject, writtenProject } from '../../project/project.test-kit.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    /** The corpus project's directory, which the run's setup wrote. */
    readonly corpusDirectory: string;
  }
}

export function setup(project: TestProject): () => void {
  const directory = writtenProject(
    Object.fromEntries(sampledWithImports().map(({ name, text }) => [name, text])),
  );
  project.provide('corpusDirectory', directory);
  return () => removedProject(directory);
}

/**
 * Writes the editor sweeps' corpus project (src/editor/lsp/corpus-client.test-kit.ts) once for the slow project's
 * run, and removes it when the run ends. Every file of every worker reads it, so it outlives them
 * all, and the run is the lifetime whose end has a teardown that runs: a fork worker is stopped
 * with SIGTERM, past its process's exit listeners (teardowns.ts).
 */

import type { TestProject } from 'vitest/node';
import { removedProject, writtenProject } from '../src/project/project.test-kit.ts';
import { sampledWithImports } from './conformance/harness/sample.ts';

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

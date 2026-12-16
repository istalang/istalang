/**
 * Every editor sweep over the corpus, run in slices, one per `editor-corpus-<n>.sweep.test.ts`
 * beside this module (test/slices.ts). A slice is one test file with one corpus client: the corpus
 * checked in process and by the server once for every sweep's share of the slice, rather than once
 * a sweep, which cost more than most sweeps' own requests. Each sweep deals its own items round the
 * slices, so slicing finer is adding a file.
 */

import { sliceOf } from '../../../test/slices.ts';
import { type CorpusSweep, sharedCorpusClient } from './corpus-client.test-kit.ts';
import { diagnosticsSweep } from './diagnostics.sweep.ts';
import { completionSweep } from './providers/completion-corpus.sweep.ts';
import { formattingSweep } from './providers/edits/formatting.sweep.ts';
import { hoverSweep } from './providers/hover.sweep.ts';
import { inlayHintsSweep } from './providers/inlay-hints.sweep.ts';
import { definitionSweep } from './providers/navigation/definition.sweep.ts';
import { referencesSweep } from './providers/navigation/references.sweep.ts';
import { renameSweep } from './providers/navigation/rename.sweep.ts';
import { documentSymbolsSweep } from './providers/outline/document-symbols.sweep.ts';
import { foldingRangesSweep } from './providers/outline/folding-ranges.sweep.ts';
import { semanticTokensSweep } from './providers/semantic-tokens.sweep.ts';
import { signatureHelpSweep } from './providers/signature-help.sweep.ts';
import { leftOpenSignatureHelpSweep } from './providers/signature-help-left-open.sweep.ts';

const sweeps: readonly CorpusSweep[] = [
  diagnosticsSweep,
  completionSweep,
  formattingSweep,
  hoverSweep,
  inlayHintsSweep,
  definitionSweep,
  referencesSweep,
  renameSweep,
  documentSymbolsSweep,
  foldingRangesSweep,
  semanticTokensSweep,
  signatureHelpSweep,
  leftOpenSignatureHelpSweep,
];

/** Registers every sweep's share of the slice `file` (its `import.meta.url`), on one client. */
export function editorCorpusSlice(file: string): void {
  const slice = sliceOf(file);
  const client = sharedCorpusClient();
  for (const sweep of sweeps) {
    sweep(slice, client);
  }
}

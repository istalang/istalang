/**
 * Signature help at a call being typed, over the corpus's own files: the text cut right after one
 * of a call's arguments gets the help the same cut gets with the call closed. The cut drops what
 * follows, a function declared further down included, so the two are compared with each other
 * rather than with the whole module's help.
 *
 * It drives the corpus workspace, loaded as the server loads the corpus, not the protocol: a server
 * re-diagnoses every open document once changes pause, which a loaded machine makes happen between
 * a cut's own changes, so each cut cost a whole corpus pass. The checker takes over from the corpus
 * checked whole, as the server's does once it has published.
 *
 * Every cut rebuilds the program, so a property samples `cutsPerTest` of them in each of `tests`
 * long-limit tests (test/timeouts.ts), dealt round the editor sweeps' slices.
 */

import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import type { ModuleId } from '../../../compiler/program/module-ids.ts';
import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { nodesUnder } from '../../../compiler/syntax/tree/traversal.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { signatureHelpAt } from '../../language-service/signatures/signature-help.ts';
import {
  type CorpusSweep,
  programDocuments as documents,
  corpusWorkspace as workspace,
} from '../corpus-client.test-kit.ts';

/** The active signature and parameter at `offset` once `module`'s text is `text`. */
function helpIn(module: ModuleId, text: string, offset: number): string {
  workspace.write(module, text);
  const help = signatureHelpAt(workspace.program, module, offset);
  const active = help?.active === undefined ? undefined : help.signatures[help.active];
  return `${active?.label ?? ''} [${active?.activeParameter ?? ''}]`;
}

/** Where help at the end of `text` cut at `end` differs from the help the cut closed by `)` gets. */
function leftOpenMismatch(module: ModuleId, text: string, end: number): readonly string[] {
  const cut = text.slice(0, end);
  const open = helpIn(module, cut, end);
  const closed = helpIn(module, `${cut})`, end);
  workspace.write(module, text);
  return open === closed ? [] : [`${open} ≠ ${closed}`];
}

/** The end of every argument of every call in the corpus's own files. */
const argumentEnds = documents
  .filter(({ uri }) => uri.startsWith('file:'))
  .flatMap(({ module, tree }) =>
    nodesUnder(tree, tree.root).flatMap((node) =>
      node.kind === 'Call'
        ? node.arguments.map((argument) => ({ module, end: spanIn(tree, argument.span).end }))
        : [],
    ),
  );

/** The cuts a test samples. */
const cutsPerTest = 20;

/** The sampling tests, each taking `cutsPerTest` cuts. */
const tests = Array.from({ length: 3 }, (_, index) => `sample ${index + 1} of 3`);

/** Registers the sampling tests `slice` runs. */
export const leftOpenSignatureHelpSweep: CorpusSweep = (slice) => {
  const dealt = slice.of(tests);
  if (dealt.length === 0) {
    return;
  }

  describe('signature help over the corpus', () => {
    beforeAll(() => {
      for (const { module } of documents) {
        workspace.diagnosticsOf(module);
      }
    }, longTestTimeout);

    it.each(dealt)(
      'gives a call left open the help it gets closed, %s',
      () => {
        expect(argumentEnds.length).toBeGreaterThan(0);
        fc.assert(
          fc.property(fc.constantFrom(...argumentEnds), ({ module, end }) => {
            const text =
              workspace.treeOf(module)?.source.text ??
              unreachable(`The workspace holds no ${module}, which the corpus program does.`);
            expect(leftOpenMismatch(module, text, end)).toEqual([]);
          }),
          { numRuns: cutsPerTest },
        );
      },
      longTestTimeout,
    );
  });
};

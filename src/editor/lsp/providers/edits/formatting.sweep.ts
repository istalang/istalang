/**
 * Formatting every corpus and std module through the protocol gives what `ista fmt` writes: the
 * canonical format with the spellings checking settles (formatter/format.ts `formatCheckedModule`),
 * as one edit of the whole text, or none where the text is canonical already or its banner
 * disables formatting. What checking settles is keyed by the program's own nodes, so a module the
 * program holds is formatted from its tree there; one it doesn't, unchecked.
 */

import { describe, expect, it } from 'vitest';
import { DocumentFormattingRequest } from 'vscode-languageserver/node';
import { formattingOf } from '../../../../compiler/compile.ts';
import { formatCheckedModule, formatModule } from '../../../../formatter/format.ts';
import {
  type CorpusSweep,
  corpusDocuments,
  corpusDocumentsOf,
  corpusProgram,
} from '../../corpus-client.test-kit.ts';

/** Registers the documents `slice` runs. */
export const formattingSweep: CorpusSweep = (slice, client) => {
  describe('formatting a document', () => {
    it.each(slice.of(corpusDocuments))(
      'gives the canonical format as one edit of the whole text, or none, as its banner asks: $name',
      async ({ uri, text, tree }) => {
        const edits =
          (await client().connection.sendRequest(DocumentFormattingRequest.type, {
            textDocument: { uri },
            options: { tabSize: 8, insertSpaces: false },
          })) ?? [];
        const module = corpusDocumentsOf.moduleOf(uri);
        const checked = corpusProgram.modules.get(module)?.tree;
        const formatted =
          (checked === undefined
            ? formatModule(tree)
            : formatCheckedModule(checked, () => formattingOf(corpusProgram, module))) ?? text;
        const lines = text.split('\n');
        const whole = {
          start: { line: 0, character: 0 },
          end: { line: lines.length - 1, character: lines.at(-1)?.length },
        };
        expect(edits).toEqual(formatted === text ? [] : [{ range: whole, newText: formatted }]);
      },
    );
  });
};

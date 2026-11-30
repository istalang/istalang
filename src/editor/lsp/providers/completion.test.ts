/**
 * Completion a typed character asks for, through the protocol; completion over the whole corpus is
 * its sweep (completion-corpus.sweep.ts).
 */

import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CompletionRequest, CompletionTriggerKind } from 'vscode-languageserver/node';
import { corpusDirectory } from '../../../../test/corpus/programs.ts';
import { connectedClient } from '../server.test-kit.ts';

describe('completion a typed character asks for', () => {
  it('offers fields alone after a `{` or `,` in a literal, and nothing after one elsewhere', async () => {
    const own = await connectedClient(corpusDirectory);
    const uri = pathToFileURL(`${corpusDirectory}typed-literal.ista`).href;
    const lines = ['struct Pair:', '  first: Int', '  second: Int', '', 'fn f(a: Int) -> Pair:'];
    await own.open(uri, [...lines, '  const b = [a, a]', '  Pair{first: a, }', ''].join('\n'));
    const labels = async (line: number, character: number, triggerCharacter: string) => {
      const items = await own.connection.sendRequest(CompletionRequest.type, {
        textDocument: { uri },
        position: { line, character },
        context: { triggerKind: CompletionTriggerKind.TriggerCharacter, triggerCharacter },
      });
      return (Array.isArray(items) ? items : (items?.items ?? [])).map(({ label }) => label);
    };
    expect(await labels(6, 7, '{')).toEqual(['second']);
    expect(await labels(6, 16, ',')).toEqual(['second']);
    expect(await labels(5, 15, ',')).toEqual([]);
  });
});

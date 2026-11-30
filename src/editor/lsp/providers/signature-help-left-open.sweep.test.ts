/**
 * Signature help at a call being typed, over the corpus's own files, through the protocol: the
 * text cut right after one of a call's arguments gets the help the same cut gets with the call
 * closed. The cut drops what follows, a function declared further down included, so the two are
 * compared with each other rather than with the whole module's help.
 *
 * Every cut rebuilds and re-checks the whole corpus program twice, so the cuts are sampled, a
 * property's `sampledCuts` runs, slow-tier work (test/timeouts.ts): taking every one held a worker
 * for minutes.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type Position, SignatureHelpRequest } from 'vscode-languageserver/node';
import { slowTestTimeout } from '../../../../test/timeouts.ts';
import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { nodesUnder } from '../../../compiler/syntax/tree/traversal.ts';
import type { SourceText } from '../../../foundation/text/source-text.ts';
import { programDocuments as documents, sharedCorpusClient } from '../corpus-client.test-kit.ts';
import { rangeOf } from '../locations.ts';
import type { TestClient } from '../server.test-kit.ts';
import { activeOf } from './signature-help.test-kit.ts';

/** The active signature at `position` once `client`'s text of `uri` is `text`. */
async function helpIn(client: TestClient, uri: string, text: string, position: Position) {
  await client.change(uri, text);
  return activeOf(
    await client.connection.sendRequest(SignatureHelpRequest.type, {
      textDocument: { uri },
      position,
    }),
  );
}

/**
 * Where help at the end of `source` cut at `end` differs from the help the cut closed by `)` gets.
 * The document gets its whole text back after.
 */
async function leftOpenMismatch(
  client: TestClient,
  uri: string,
  source: SourceText,
  end: number,
): Promise<readonly string[]> {
  const position = rangeOf(source, { start: end, end }).start;
  const cut = source.text.slice(0, end);
  const open = await helpIn(client, uri, cut, position);
  const closed = await helpIn(client, uri, `${cut})`, position);
  await client.change(uri, source.text);
  return open.label === closed.label && open.parameter === closed.parameter
    ? []
    : [`${open.label} [${open.parameter}] ≠ ${closed.label} [${closed.parameter}]`];
}

/** The end of every argument of every call in the corpus's own files. */
const argumentEnds = documents
  .filter(({ uri }) => uri.startsWith('file:'))
  .flatMap(({ uri, tree }) =>
    nodesUnder(tree, tree.root).flatMap((node) =>
      node.kind === 'Call'
        ? node.arguments.map((argument) => {
            const { end } = spanIn(tree, argument.span);
            return { uri, source: tree.source, end };
          })
        : [],
    ),
  );

/** The cuts a run of the sweep takes. */
const sampledCuts = 60;

describe('signature help over the corpus', () => {
  const client = sharedCorpusClient();

  it('gives a call left open the help it gets closed', { timeout: slowTestTimeout }, async () => {
    expect(argumentEnds.length).toBeGreaterThan(0);
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...argumentEnds), async ({ uri, source, end }) => {
        expect(await leftOpenMismatch(client(), uri, source, end)).toEqual([]);
      }),
      { numRuns: sampledCuts },
    );
  });
});

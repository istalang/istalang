/**
 * Signature help through the protocol where no signature is the active one: a call a field loop's
 * passes resolve to different functions lists each, marking none active, as LSP spells it (no
 * active signature, a null active parameter). Which functions those are is the language service's
 * (field-loop-calls.test.ts); the corpus may hold no such call (signature-help.sweep.ts).
 */

import { join } from 'node:path';
import { expect, it } from 'vitest';
import { SignatureHelpRequest } from 'vscode-languageserver/node';
import { tempProject } from '../../../project/project.test-kit.ts';
import { fileUriOf } from '../diagnostics.test-kit.ts';
import { connectedClient, sharedClient } from '../server.test-kit.ts';

const text = [
  'struct Pair:',
  '  a: Int',
  '  b: String',
  'fn show(x: Int) -> Int: 1',
  'fn show(x: String) -> Int: 2',
  'fn f(p: Pair) -> Int:',
  '  let n = 0',
  '  for k, v in ...p:',
  '    n += show(v)',
  '  n',
  '',
].join('\n');

const root = tempProject({ 'main.ista': text });
const uri = fileUriOf(join(root, 'main.ista'));
const client = sharedClient(() => connectedClient(root));

it("marks none active where a field loop's passes call different functions", async () => {
  await client().open(uri, text);
  const help = await client().connection.sendRequest(SignatureHelpRequest.type, {
    textDocument: { uri },
    position: { line: 8, character: '    n += show('.length },
  });
  expect(help?.signatures.map(({ label }) => label)).toEqual([
    'fn show(x: Int) -> Int',
    'fn show(x: String) -> Int',
  ]);
  expect(help?.activeSignature).toBeUndefined();
  expect(help?.activeParameter).toBeNull();
});

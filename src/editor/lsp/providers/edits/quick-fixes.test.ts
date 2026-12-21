/**
 * Quick fixes through the protocol: each applies through a code action and leaves its diagnostic
 * gone, and an alias fix applies the checked call's name and labels together, exactly as document
 * formatting does.
 */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import {
  CodeActionRequest,
  DiagnosticSeverity,
  DocumentFormattingRequest,
  RenameRequest,
} from 'vscode-languageserver/node';
import { applyEdits } from '../../../../foundation/text/edits.ts';
import { createSourceText } from '../../../../foundation/text/source-text.ts';
import { tempProject } from '../../../../project/project.test-kit.ts';
import { spanOf } from '../../locations.ts';
import { connectedClient } from '../../server.test-kit.ts';

it('publishes an alias hint and returns the complete formatter rewrite as a quick fix', async () => {
  const root = tempProject({ 'main.ista': '' });
  const uri = pathToFileURL(join(root, 'main.ista')).href;
  const client = await connectedClient(root);
  const text = 'fn f(xs: Array<Int>): xs.any(predicate: fn n: n == 2)\n';
  const publishing = client.nextDiagnostics(uri);
  await client.open(uri, text);
  const hints = await publishing;
  const range = (word: string) => {
    const character = text.indexOf(word);
    return { start: { line: 0, character }, end: { line: 0, character: character + word.length } };
  };
  expect(hints).toEqual([
    expect.objectContaining({
      severity: DiagnosticSeverity.Hint,
      range: range('any'),
      message: "'any' is an alias for 'some'.",
    }),
  ]);
  const actions = await client.connection.sendRequest(CodeActionRequest.type, {
    textDocument: { uri },
    range: range('any'),
    context: { diagnostics: [...hints], only: ['quickfix'] },
  });
  expect(actions).toEqual([
    expect.objectContaining({
      kind: 'quickfix',
      edit: {
        changes: {
          [uri]: [
            { range: range('any'), newText: 'some' },
            { range: range('predicate'), newText: 'test' },
          ],
        },
      },
    }),
  ]);
  const formatting = await client.connection.sendRequest(DocumentFormattingRequest.type, {
    textDocument: { uri },
    options: { tabSize: 2, insertSpaces: true },
  });
  expect(formatting?.[0]?.newText).toBe(text.replace('any(predicate:', 'some(test:'));
});

it('explains a competing overload in the requested quick fix and returns zero edits', async () => {
  const root = tempProject({
    'main.ista': '',
    'types.ista': 'struct X\nfn real(self: X, key: 1) -> Int: 2',
    'lib.ista': `from './types' import X\nfn real(self: X, key: Int) -> Int: key\n@AliasFor{"real"} fn old(self: X, needle: Int) -> Int`,
  });
  const uri = pathToFileURL(join(root, 'main.ista')).href;
  const client = await connectedClient(root);
  const response = client.nextDiagnostics(uri);
  await client.open(
    uri,
    "from './types' import X\nfrom './lib' import old, real\nfn f(x:X) -> Int: x.old(needle: 1)",
  );
  const [hint] = await response;
  expect(hint?.message).toBe("'old' is an alias for 'real'.");
  if (!hint) {
    throw new Error('Missing alias hint');
  }
  const actions = await client.connection.sendRequest(CodeActionRequest.type, {
    textDocument: { uri },
    range: hint.range,
    context: { diagnostics: [hint] },
  });
  expect(actions).toEqual([
    {
      kind: 'quickfix',
      title: "Use 'real' for 'old'",
      disabled: { reason: expect.stringContaining('overload') },
    },
  ]);
});

it('renames an ordinary declaration, import and call through textDocument/rename alongside an alias', async () => {
  const root = tempProject({ 'main.ista': '', 'lib.ista': 'fn plain() -> Int: 1' });
  const uri = pathToFileURL(join(root, 'main.ista')).href;
  const library = pathToFileURL(join(root, 'lib.ista')).href;
  const client = await connectedClient(root);
  const receive = client.nextDiagnostics(uri);
  await client.open(
    uri,
    'from \'./lib\' import plain\nfn target(n: Int) -> Int: n\n@AliasFor{"target"} fn old(n: Int) -> Int\nfn f() -> Int: old(plain())',
  );
  await receive;
  const rename = (line: number, character: number, newName: string) =>
    client.connection.sendRequest(RenameRequest.type, {
      textDocument: { uri },
      position: { line, character },
      newName,
    });
  const result = await rename(0, 21, 'renamed');
  const edits = (document: string) =>
    result?.changes?.[document]?.map((edit) => [edit.range.start.line, edit.newText]);
  expect(edits(library)).toEqual([[0, 'renamed']]);
  expect(edits(uri)).toEqual([
    [0, 'renamed'],
    [3, 'renamed'],
  ]);
  await expect(rename(1, 4, 'another')).rejects.toThrow('AliasFor');
});

it.each([
  [2143, 'fn f(mut mut xs: Array<Int>) -> Array<Int>: xs'],
  [2145, 'fn f(esc xs: &Array<Int>): xs.push(1)'],
  [5009, 'fn f() -> Int: { let x = 1; x }'],
])(
  'applies the fix for %i through a code action, and the diagnostic is gone',
  async (code, text) => {
    const root = tempProject({ 'main.ista': '' });
    const uri = pathToFileURL(join(root, 'main.ista')).href;
    const client = await connectedClient(root);
    const published = client.nextDiagnostics(uri);
    await client.open(uri, text);
    const diagnostic = (await published).find((each) => each.code === code);
    if (diagnostic === undefined) {
      throw new Error(`No diagnostic ${code}.`);
    }
    const [action] =
      (await client.connection.sendRequest(CodeActionRequest.type, {
        textDocument: { uri },
        range: diagnostic.range,
        context: { diagnostics: [diagnostic], only: ['quickfix'] },
      })) ?? [];
    const edits =
      action !== undefined && 'edit' in action ? action.edit?.changes?.[uri] : undefined;
    if (edits === undefined) {
      throw new Error(`No fix for ${code}.`);
    }
    const republished = client.nextDiagnostics(uri);
    const source = createSourceText('main.ista', text);
    const spans = edits.map(({ range, newText }) => ({
      span: spanOf(source, range),
      text: newText,
    }));
    await client.change(uri, applyEdits(text, spans));
    expect((await republished).map((each) => each.code)).not.toContain(code);
  },
);

it('offers nothing for a request that asks for another kind of action, or for a range away from the diagnostic', async () => {
  const root = tempProject({ 'main.ista': '' });
  const uri = pathToFileURL(join(root, 'main.ista')).href;
  const client = await connectedClient(root);
  const text = 'fn f() -> Int: { let x = 1; x }\nfn g() -> Int: 2\n';
  const published = client.nextDiagnostics(uri);
  await client.open(uri, text);
  const diagnostic = (await published).find((each) => each.code === 5009);
  if (diagnostic === undefined) {
    throw new Error('No diagnostic 5009.');
  }
  const ask = (range: typeof diagnostic.range, only: string[]) =>
    client.connection.sendRequest(CodeActionRequest.type, {
      textDocument: { uri },
      range,
      context: { diagnostics: [diagnostic], only },
    });
  expect(await ask(diagnostic.range, ['refactor'])).toEqual([]);
  const away = { start: { line: 1, character: 0 }, end: { line: 1, character: 5 } };
  expect(await ask(away, ['quickfix'])).toEqual([]);
  expect(await ask(diagnostic.range, ['quickfix'])).toHaveLength(1);
});

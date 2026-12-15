/**
 * Completion a typed character asks for, through the protocol; completion over the whole corpus is
 * its sweep (completion-corpus.sweep.ts).
 */

import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CompletionTriggerKind, TextEdit } from 'vscode-languageserver/node';
import { conformanceDirectory } from '../../../../test/conformance/harness/tree.ts';
import { createSourceText } from '../../../foundation/text/source-text.ts';
import { rangeOf, spanOf } from '../locations.ts';
import { connectedClient } from '../server.test-kit.ts';

describe('completion a typed character asks for', () => {
  it('offers fields alone after a `{` or `,` in a literal, and nothing after one elsewhere', async () => {
    const own = await connectedClient(conformanceDirectory);
    const uri = pathToFileURL(`${conformanceDirectory}typed-literal.ista`).href;
    const lines = ['struct Pair:', '  first: Int', '  second: Int', '', 'fn f(a: Int) -> Pair:'];
    await own.open(uri, [...lines, '  const b = [a, a]', '  Pair{first: a, }', ''].join('\n'));
    const labels = async (line: number, character: number, triggerCharacter: string) => {
      const items = await own.completed({
        textDocument: { uri },
        position: { line, character },
        context: { triggerKind: CompletionTriggerKind.TriggerCharacter, triggerCharacter },
      });
      return items.map(({ label }) => label);
    };
    expect(await labels(6, 7, '{')).toEqual(['second']);
    expect(await labels(6, 16, ',')).toEqual(['second']);
    expect(await labels(5, 15, ',')).toEqual([]);
  });
});

describe("an accepted item replaces what it completes, not the editor's word", () => {
  /**
   * The text `lines` make once the item labelled `label` at their end is accepted by its text edit;
   * the text as it was for an item with none, and undefined for no such item.
   */
  async function accepted(lines: readonly string[], label: string): Promise<string | undefined> {
    const own = await connectedClient(conformanceDirectory);
    const uri = pathToFileURL(
      `${conformanceDirectory}12-errors-and-panics/00-errors-and-panics/replaced-text.ista`,
    ).href;
    const source = createSourceText(uri, lines.join('\n'));
    await own.open(uri, source.text);
    const items = await own.completed({
      textDocument: { uri },
      position: rangeOf(source, { start: source.text.length, end: source.text.length }).start,
    });
    const item = items.find((each) => each.label === label);
    const edit = item?.textEdit;
    if (edit === undefined || !TextEdit.is(edit)) {
      return item && source.text;
    }
    const { start, end } = spanOf(source, edit.range);
    return `${source.text.slice(0, start)}${edit.newText}${source.text.slice(end)}`;
  }

  it("an import path's segment, `-` and all", async () => {
    expect(await accepted(["import * as p from './panic-af"], 'panic-after-separators')).toBe(
      "import * as p from './panic-after-separators",
    );
  });

  it.each([
    ['a String literal', '"'],
    ['a raw String literal', '"""'],
  ])("%s's text, its quotes kept", async (_literal, opener) => {
    const declared = ['fn f(mode: "read-only" | "read-write") -> Int:', '  1'];
    expect(await accepted([...declared, `const g = f(${opener}read-o`], 'read-only')).toBe(
      [...declared, `const g = f(${opener}read-only`].join('\n'),
    );
  });

  it("only the text on the cursor's line of a raw String literal spanning lines", async () => {
    const declared = ['fn f(mode: "read-only" | "read-write") -> Int:', '  1'];
    const opened = [...declared, 'const g = f("""first', 'read-o'];
    expect(await accepted(opened, 'read-only')).toBe(
      [...declared, 'const g = f("""first', 'read-only'].join('\n'),
    );
  });
});

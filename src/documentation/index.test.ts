/** Highlighting over every example the spec shows, and the paths a document's setup and std have. */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { specExamples } from '../../test/spec-examples.ts';
import { parseText } from '../compiler/parser/parse.test-kit.ts';
import { semanticTokensOf } from '../editor/language-service/semantic-tokens/semantic-tokens.ts';
import { checkDocument, highlight, setupPathOf } from './index.ts';

it("highlights each of the spec's examples as an editor does", () => {
  for (const { code } of specExamples) {
    expect(highlight(code)).toEqual(semanticTokensOf(parseText(code)));
  }
});

it("names a document's setup beside it", () => {
  expect(setupPathOf('docs/start/quick.start.mdx')).toBe('docs/start/quick.start.setup.ista');
  expect(setupPathOf('skills/istalang/SKILL.md')).toBe('skills/istalang/SKILL.setup.ista');
});

it('checks every example of a document on the setup beside it', () => {
  const directory = mkdtempSync(join(tmpdir(), 'ista-page-'));
  try {
    const page = join(directory, 'page.md');
    writeFileSync(page, '```ista statements\nlimit()\n```\n\n```ista statements\nlimt()\n```\n');
    const refusedLines = () =>
      checkDocument(page).flatMap(({ example, refusal }) => (refusal ? [example.line] : []));
    expect(refusedLines()).toEqual([2, 6]);
    writeFileSync(join(directory, 'page.setup.ista'), 'fn limit(): 3\n');
    expect(refusedLines()).toEqual([6]);
  } finally {
    rmSync(directory, { recursive: true });
  }
});

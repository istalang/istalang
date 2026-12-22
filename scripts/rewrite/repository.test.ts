/** The rewriter over a repository on disk reaches the examples of its documents, their setups and the benchmark. */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { textOf } from '../../src/foundation/text/span.ts';
import type { Pass } from './pass.ts';
import { rewriteRepository } from './repository.ts';

/** A pass renaming every `total` to `price`. */
const renaming: Pass = ({ source, tokens }) =>
  tokens
    .filter((token) => token.kind === 'identifier' && textOf(source, token.span) === 'total')
    .map((token) => ({ rule: 'rename', edits: [{ span: token.span, text: 'price' }] }));

let root = '';

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ista-rewrite-'));
});

afterEach(() => {
  rmSync(root, { recursive: true });
});

it('rewrites a page’s examples and setup, no other text of either, and the benchmark', () => {
  const page = 'website/src/content/docs/start/quickstart.mdx';
  const files = {
    [page]:
      'The total:\n\n```ista statements title="a.ista"\nlog(total)\n```\n\n```sh\ntotal\n```\n',
    'website/src/content/docs/start/quickstart.setup.ista': 'const total = 1 # total\n',
    'website/src/content/docs/start/notes.ista': 'const total = 1\n',
    'skills/istalang/SKILL.md': '```ista\nconst total = 1\n```\n',
    'docs/spec/01-a/01-b.md': '```ista fragment\ntotal …\n```\n',
    'scripts/skill-bench/tasks/a/solution/a.ista': 'const total = 1\n',
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  const after = Object.fromEntries(
    rewriteRepository(root, renaming).map((rewrite) => [rewrite.path, rewrite.after]),
  );
  expect(after).toEqual({
    [page]: files[page].replace('log(total)', 'log(price)'),
    'website/src/content/docs/start/quickstart.setup.ista': 'const price = 1 # total\n',
    'skills/istalang/SKILL.md': '```ista\nconst price = 1\n```\n',
    'docs/spec/01-a/01-b.md': '```ista fragment\nprice …\n```\n',
    'scripts/skill-bench/tasks/a/solution/a.ista': 'const price = 1\n',
  });
});

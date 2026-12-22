/**
 * A module and the examples of its docstrings as sources: the code is rewritten wherever it stands,
 * the words around it never, and fences that hold no example leave the module rewritten alone.
 */

import { describe, expect, it } from 'vitest';
import { textOf } from '../../../src/foundation/text/span.ts';
import { rewriteFile } from '../engine.ts';
import type { Pass } from '../pass.ts';
import { embedIsta } from './ista-file.ts';

/** A pass renaming every `total` to `price`, a line after each. */
const renaming: Pass = ({ source, tokens }) =>
  tokens
    .filter((token) => token.kind === 'identifier' && textOf(source, token.span) === 'total')
    .map((token) => ({ rule: 'rename', edits: [{ span: token.span, text: 'price(\n)' }] }));

const rewritten = (contents: string) => rewriteFile('m.ista', contents, embedIsta, renaming);

/** A module whose own docstring and a function's each show an example. */
const documented = `# total
"""
The total:

\`\`\`ista
const a = total
\`\`\`
"""

fn f() -> Int:
  """
  A total.

  \`\`\`ista statements
  total

  f()
  \`\`\`
  """
  total
`;

/** The body's own `total`, which ends the file. */
const lastTotal = /total\n$/u;

describe('embedIsta', () => {
  it('reaches a module and the examples of its docstrings, and none of their words', () => {
    const expected = documented
      .replace('= total\n', '= price(\n)\n')
      .replace('  total\n\n', '  price(\n  )\n\n')
      .replace(lastTotal, 'price(\n)\n');
    expect(rewritten(documented).after).toBe(expected);
    expect(rewritten(`\uFEFF${documented}`).after).toBe(`\uFEFF${expected}`);
  });

  it('skips a docstring whose fence is never closed, and rewrites the module', () => {
    const contents = 'fn f() -> Int:\n  """\n  ```ista\n  total\n  """\n  total\n';
    const { after, skipped } = rewritten(contents);
    expect(after).toBe(contents.replace(lastTotal, 'price(\n)\n'));
    expect(skipped).toEqual([
      { at: contents.indexOf('"""'), reason: expect.stringContaining('never closed') },
    ]);
  });
});

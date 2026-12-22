/**
 * §19.1's fragment lists the prelude's core signatures as `prelude.ista` writes them, so each of
 * its declarations must be one the prelude makes, word for word once comments, docstrings,
 * annotations, bodies and layout are set aside: both are formatted without them, since a struct
 * with a docstring writes its fields on lines of their own. A declaration is compared by its parsed
 * header (a function's span stops at its body), and a trait by its header and each member's.
 *
 * Rejected: comparing checked types (a fragment's `-> Future<Result<T>, Ista>` against an `async`
 * function's `-> Result<T>`), which would let the fragment show a signature the prelude doesn't
 * write; the fragment is documentation of the source, not of the types.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { specCode } from '../../../test/spec-examples.ts';
import { parseText } from '../../compiler/parser/parse.test-kit.ts';
import type { SyntaxTree } from '../../compiler/syntax/tree/index.ts';
import type { AnchoredSpan } from '../../compiler/syntax/tree/positions.ts';
import { spanIn } from '../../compiler/syntax/tree/positions.ts';
import { nodesUnder } from '../../compiler/syntax/tree/traversal.ts';
import { formatText } from '../../formatter/format.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { applyEdits } from '../../foundation/text/edits.ts';

const preludeText = readFileSync(new URL('prelude.ista', import.meta.url), 'utf8');
const [fragment = ''] = specCode('19.1 Prelude');

/** The end of a header whose body follows: a `:` closing its line. */
const bodyOpening = /:[ \t]*$/mu;
const layout = /\s+/gu;

/** `text` formatted without its comments and docstrings. */
function codeAlone(text: string): string {
  const tree = parseText(text);
  const docstrings = nodesUnder(tree, tree.root)
    .filter(({ kind }) => kind === 'Docstring')
    .map(({ span }) => spanIn(tree, span));
  const code = applyEdits(
    text,
    [...tree.comments.map(({ span }) => span), ...docstrings].map((span) => ({ span, text: '' })),
  );
  return formatText(code) ?? unreachable('What sets no code aside leaves code that parses.');
}

/**
 * The header a declaration at `span` writes: past its annotations, up to its body (a function's
 * trailing `:`, or the line opening a struct's or enum's indented body), its layout collapsed.
 */
function headerAt(tree: SyntaxTree, text: string, span: AnchoredSpan, annotated: AnchoredSpan[]) {
  const { start, end } = spanIn(tree, span);
  const from = Math.max(start, ...annotated.map((each) => spanIn(tree, each).end));
  const written = text.slice(from, end);
  const bodyOpens = bodyOpening.exec(written);
  const header = bodyOpens === null ? written : written.slice(0, bodyOpens.index);
  return header.replaceAll(layout, ' ').trim();
}

/** The headers of the declarations in `text`, a trait's members each on their own. */
function headersOf(text: string): string[] {
  const code = codeAlone(text);
  const tree = parseText(code);
  return tree.root.items.flatMap((item) => {
    if (item.kind === 'ImportDeclaration' || item.kind === 'ExportDeclaration') {
      return [];
    }
    const annotations = 'annotations' in item ? (item.annotations ?? []) : [];
    const own = headerAt(
      tree,
      code,
      item.span,
      annotations.map(({ span }) => span),
    );
    const members = item.kind === 'TraitDeclaration' ? item.members : [];
    return [own, ...members.map(({ span }) => headerAt(tree, code, span, []))];
  });
}

/** The fragment's declarations the prelude doesn't make as written. */
function undeclared(shown: string): string[] {
  const declared = new Set(headersOf(preludeText));
  return headersOf(shown).filter((header) => !declared.has(header));
}

describe('the prelude fragment of §19.1', () => {
  it('shows only declarations the prelude makes, as it writes them', () => {
    expect(undeclared(fragment)).toEqual([]);
  });

  it('tells a signature that drifted from the prelude', () => {
    const drifted = fragment.replace('esc value: T)', 'value: T)');
    expect(drifted).not.toBe(fragment);
    expect(undeclared(drifted)).toEqual([
      'K fn resolve<T, K in Persistence>(self: Resolver<T, K>, value: T)',
    ]);
  });
});

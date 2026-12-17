/**
 * §19.1's fragment lists the prelude's core signatures as `prelude.ista` writes them, so each of
 * its declarations must be one the prelude makes, word for word once comments, annotations, bodies
 * and layout are set aside. A declaration is compared by its parsed header (a function's span stops
 * at its body), and a trait by its header and each member's.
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

const preludeText = readFileSync(new URL('prelude.ista', import.meta.url), 'utf8');
const [fragment = ''] = specCode('19.1 Prelude');

/** The end of a header whose body follows: a `:` closing its line. */
const bodyOpening = /:[ \t]*$/mu;
const layout = /\s+/gu;

/** `text` with every comment `tree` found blanked out, keeping each offset. */
function withoutComments(tree: SyntaxTree, text: string): string {
  return tree.comments.reduce(
    (blanked, { span }) =>
      blanked.slice(0, span.start) + ' '.repeat(span.end - span.start) + blanked.slice(span.end),
    text,
  );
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
  const tree = parseText(text);
  const blanked = withoutComments(tree, text);
  return tree.root.items.flatMap((item) => {
    if (item.kind === 'ImportDeclaration' || item.kind === 'ExportDeclaration') {
      return [];
    }
    const annotations = 'annotations' in item ? (item.annotations ?? []) : [];
    const own = headerAt(
      tree,
      blanked,
      item.span,
      annotations.map(({ span }) => span),
    );
    const members = item.kind === 'TraitDeclaration' ? item.members : [];
    return [own, ...members.map(({ span }) => headerAt(tree, blanked, span, []))];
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

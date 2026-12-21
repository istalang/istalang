/**
 * Parsing after an edit (docs/work/done/m6-m7/incremental-checking.md, 7A.7): over random edits of the
 * corpus programs, each chapter's sample, and std test modules, the tree built from the one before matches a fresh parse,
 * positions, segments' spellings, comments and diagnostics included; after an edit inside one function's body, every
 * other segment keeps its nodes. The module's own segment (its root and docstring) is always new.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { memo } from '../../../foundation/structures/memo/index.ts';
import { createSourceText } from '../../../foundation/text/source-text.ts';
import type { Token } from '../../syntax/tokens/index.ts';
import { bodyOf, type SyntaxTree } from '../../syntax/tree/index.ts';
import type { Segment } from '../../syntax/tree/positions.ts';
import { spanIn } from '../../syntax/tree/positions.ts';
import { extentIn, nodesUnder } from '../../syntax/tree/traversal.ts';
import { dump, spanViolations, strayBodies } from '../../syntax/tree/tree.test-kit.ts';
import {
  applied,
  bodyEditChoices,
  editInsideBody,
  editSequences,
  sampledEditedTexts,
} from '../edits.test-kit.ts';
import { parse, scan } from '../parse.ts';

function parsed(text: string, previous?: SyntaxTree): SyntaxTree {
  const source = createSourceText('main.ista', text);
  return parse(source, scan(source), previous);
}

const freshTrees = new Map<string, SyntaxTree>();

/** `text` parsed afresh, once per file: a tree is immutable, so every run may edit from it. */
function parsedOnce(text: string): SyntaxTree {
  return memo(freshTrees, text, () => parsed(text));
}

/** Everything a tree tells of its text: nodes, their places and segments, comments, diagnostics. */
function told(tree: SyntaxTree) {
  return {
    dump: dump(tree, tree.root),
    places: nodesUnder(tree, tree.root).map((node) => {
      const own = spanIn(tree, node.span);
      const extent = extentIn(tree, node);
      return `${node.kind} ${node.span.segment.spelling} ${own.start}-${own.end} ${extent.start}-${extent.end}`;
    }),
    comments: tree.comments,
    diagnostics: tree.diagnostics,
  };
}

/** The segments `tree`'s nodes stand in. */
function segmentsHeld(tree: SyntaxTree): ReadonlySet<Segment> {
  return new Set(nodesUnder(tree, tree.root).map((node) => node.span.segment));
}

describe('a tree parsed after an edit', () => {
  it.each(sampledEditedTexts)('matches a fresh parse of $name', ({ text }) => {
    fc.assert(
      fc.property(editSequences, (edits) => {
        let tree = parsedOnce(text);
        let edited = text;
        for (const edit of edits) {
          edited = applied(edited, edit);
          tree = parsed(edited, tree);
          expect(told(tree)).toEqual(told(parsed(edited)));
          expect(strayBodies(tree)).toEqual([]);
          expect(spanViolations(tree, tree.root)).toEqual([]);
          expect(new Set(tree.bases.keys())).toEqual(segmentsHeld(tree));
        }
      }),
      { numRuns: 5 },
    );
  });

  it.each(sampledEditedTexts)(
    'keeps every segment but the edited body of $name after an edit inside one body',
    ({ text }) => {
      const before = parsedOnce(text);
      fc.assert(
        fc.property(bodyEditChoices, (choices) => {
          const edit = editInsideBody(before, choices);
          if (edit === undefined) {
            return;
          }
          const after = parsed(edit.text, before);
          const editedBody = bodyOf(after, edit.edited);
          const oldNodes = new Set(nodesUnder(before, before.root));
          const changed = new Set(editedBody === undefined ? [] : nodesUnder(after, editedBody));
          const made = nodesUnder(after, after.root).filter(
            (node) =>
              node.span.segment !== after.root.span.segment &&
              !changed.has(node) &&
              !oldNodes.has(node),
          );
          expect(after.root.items).toEqual(before.root.items);
          expect(after.root.items.every((item, index) => item === before.root.items[index])).toBe(
            true,
          );
          expect(made.map((node) => node.kind)).toEqual([]);
          expect(editedBody).not.toBe(bodyOf(before, edit.edited));
        }),
        { numRuns: 5 },
      );
    },
  );

  it('keeps an item moved or repeated, and gives the edited copy new nodes', () => {
    const before = parsed('fn f() -> Int: 1\n\nfn g() -> Int: 2\n');
    const after = parsed('fn g() -> Int: 2\n\nfn f() -> Int: 1\n\nfn f() -> Int: 3\n', before);
    const [g, f, other] = after.root.items;
    expect(f).toBe(before.root.items[0]);
    expect(g).toBe(before.root.items[1]);
    expect(other).not.toBe(before.root.items[0]);
  });

  it('keeps a header whose body changed, with the new body', () => {
    const before = parsed('fn f() -> Int:\n  const x = 1\n  x\n');
    const after = parsed('fn f() -> Int:\n  const x = 2\n  x\n', before);
    const [f] = after.root.items;
    expect(f).toBe(before.root.items[0]);
    expect(f?.kind === 'FunctionDeclaration' && bodyOf(after, f)).not.toBe(
      f?.kind === 'FunctionDeclaration' && bodyOf(before, f),
    );
  });

  it('parses a header again when its edited body starts or stops reading __caller', () => {
    const reading = 'fn f() using{g: Int} -> Caller?: __caller\n';
    const notReading = 'fn f() using{g: Int} -> Caller?: none\n';
    for (const [before, after] of [
      [notReading, reading],
      [reading, notReading],
    ] as const) {
      const previous = parsed(before);
      const [f] = parsed(after, previous).root.items;
      expect(f).not.toBe(previous.root.items[0]);
      expect(f?.kind === 'FunctionDeclaration' && f.readsCaller).toBe(after === reading);
    }
  });

  it('parses again a function whose body stands in its header, when its body changed', () => {
    const before = parsed('i: fn f() -> Int:\n  1\n');
    const text = 'i: fn f() -> Int:\n  2\n';
    expect(told(parsed(text, before))).toEqual(told(parsed(text)));
  });

  it('parses a body again when what its parse read past its last statement changed', () => {
    const before = parsed('fn f():\n  g(x)\n');
    const text = 'fn f():\n  g(x)\n ,\n';
    expect(told(parsed(text, before))).toEqual(told(parsed(text)));
  });

  it('keeps a body when only line breaks and comments after its last token changed', () => {
    const before = parsed('fn f() -> Int:\n  g(x)');
    const after = parsed('fn f() -> Int:\n  g(x)\n# note\n\nfn h() -> Int: 1\n', before);
    const [f] = after.root.items;
    expect(f?.kind === 'FunctionDeclaration' && bodyOf(after, f)).toBe(
      f?.kind === 'FunctionDeclaration' && bodyOf(before, f),
    );
  });

  it('parses an item again when the indentation its line begins with changed', () => {
    const before = parsed('fn f() -> Int:\n  1\n');
    const after = parsed(' fn f() -> Int:\n  1\n', before);
    expect(after.root.items[0]).not.toBe(before.root.items[0]);
  });
});

it('reclassifies slashes and raw text across revisions', () => {
  const values = [
    '[count / 2]',
    '[count, /x/i] # trailing comment',
    '[\n  /x/i\n  /y+/\n]',
    '[\n  count\n  / 2\n]',
    '`${/[/]/.test("/")}`',
    '`${/[/.test("/")}`',
    '"""C:\\tmp"""',
  ];
  let previous: SyntaxTree | undefined;
  for (const value of values) {
    const source = `const value = ${value}\nfn stable(): 1\n`;
    previous = parsed(source, previous);
    expect(told(previous)).toEqual(told(parsed(source)));
  }
});

it('checks the selected slash tokens before reusing an otherwise unchanged function body', () => {
  const functionText = 'fn ok():\n  a\n  /b/.test("b")\n';
  const source = createSourceText('edited.ista', functionText);
  const scanned = scan(source);
  // Supply the division tokenization of those same bytes, as a different enclosing region can.
  const tokens = scanned.tokens.flatMap((token): readonly Token[] => {
    if (token.kind !== 'regex') {
      return [token];
    }
    const { start, end } = token.span;
    return [
      { kind: '/', firstOnLine: true, span: { start, end: start + 1 } },
      { kind: 'identifier', firstOnLine: false, span: { start: start + 1, end: end - 1 } },
      { kind: '/', firstOnLine: false, span: { start: end - 1, end } },
    ];
  });
  const other = { ...scanned, tokens };
  const divided = parse(source, other);
  const regex = parse(source, scanned, divided);
  expect(told(regex)).toEqual(told(parse(source, scanned)));
  expect(told(parse(source, other, regex))).toEqual(told(divided));
  expect(regex.root.items[0]).toBe(divided.root.items[0]);
});

it('agrees with a fresh tree when an unclosed index before a function is removed and restored', () => {
  const good = 'fn ok() -> Bool:\n  1\n  /b/.test("b")\n';
  const broken = `fn bad(): xs[\n${good}`;
  let tree = parsed(broken);
  for (const source of [good, broken, good]) {
    tree = parsed(source, tree);
    expect(told(tree)).toEqual(told(parsed(source)));
  }
});

it('restores a column-zero named lambda in an index when the preceding declaration is repaired', () => {
  const good = 'fn ok(xs: Array<Int>, by: Int):\n  xs[\nfn named():\n  12\n  /3] / by\n  / ]/\n';
  const broken = `fn bad(): xs[\n${good}`;
  const clean = parsed(good);
  expect(clean.diagnostics).toEqual([]);
  expect(clean.root.items.map((item) => item.kind)).toEqual(['FunctionDeclaration']);
  expect(clean.regexes.map((token) => token.value)).toEqual([' ]']);
  let tree = clean;
  for (const text of [broken, good, broken, good]) {
    tree = parsed(text, tree);
    expect(told(tree)).toEqual(told(parsed(text)));
  }
  expect(told(tree)).toEqual(told(clean));
});

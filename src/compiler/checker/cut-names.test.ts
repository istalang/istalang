/**
 * A name cut short, as code being typed leaves one: a dot no name follows yet, after the name of a
 * type, a pattern or a literal (`Pair.{a}`), or after a member's target (`p.`). The parser reports
 * the missing name, and nothing more is reported at it: a name naming nothing was reported where it
 * was written, so what reads it fails silently. Each cut is made in a corpus program, and kept only
 * where the parser reports at it: a dot may read on across a line break into the next name (§2.1),
 * which makes a qualified name, not a cut. A name a namespace doesn't export is the binder's to
 * report alike.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { runPrograms } from '../../../test/corpus/programs.ts';
import { slowTestTimeout } from '../../../test/timeouts.ts';
import { reportedOnce } from '../../foundation/diagnostics/diagnostic.test-kit.ts';
import { createSourceText } from '../../foundation/text/source-text.ts';
import { stdProgramOf } from '../binder/bind.test-kit.ts';
import { checkedAfterStd, diagnosedAt } from '../compile.test-kit.ts';
import { parse, scan } from '../parser/parse.ts';
import type { SyntaxTree } from '../syntax/tree/index.ts';
import { lastName } from '../syntax/tree/node.ts';
import { spanIn } from '../syntax/tree/positions.ts';
import { nodesUnder } from '../syntax/tree/traversal.ts';
import { reported } from './check.test-kit.ts';

/**
 * A corpus program with one name cut short: `from` starts what the dot follows, `at` is the name.
 */
interface Cut {
  readonly text: string;
  readonly from: number;
  readonly at: number;
}

/** `text` parsed as module `main.ista`. */
function parsed(text: string): SyntaxTree {
  const source = createSourceText('main.ista', text);
  return parse(source, scan(source));
}

/**
 * Every cut of `text` the parser reports: a dot after each named type's and pattern's name, each
 * member's name dropped.
 */
function cutsOf(text: string): readonly Cut[] {
  return candidateCutsOf(text).filter(parserReportsAt);
}

function candidateCutsOf(text: string): readonly Cut[] {
  const tree = parsed(text);
  return nodesUnder(tree, tree.root).flatMap((node): Cut[] => {
    if (node.kind === 'NamedType' || node.kind === 'NamePattern') {
      const [first] = node.path;
      const { end } = spanIn(tree, lastName(node.path).span);
      const from = spanIn(tree, first.span).start;
      return [{ text: `${text.slice(0, end)}.${text.slice(end)}`, from, at: end + 1 }];
    }
    if (node.kind === 'MemberAccess') {
      const member = spanIn(tree, node.member.span);
      const from = spanIn(tree, node.target.span).start;
      const cut = `${text.slice(0, member.start)}${text.slice(member.end)}`;
      return [{ text: cut, from, at: member.start }];
    }
    return [];
  });
}

/** Whether the parser reports something at `cut`'s name, with only whitespace before it. */
function parserReportsAt({ text, at }: Cut): boolean {
  return parsed(text).diagnostics.some(
    ({ span }) => span.start >= at && text.slice(at, span.start).trim() === '',
  );
}

/** Each cut, with the corpus program it cuts and where, which a failure names. */
const cuts = runPrograms.flatMap(({ name, text }) =>
  cutsOf(text).map((cut) => ({ ...cut, site: `${name}@${cut.at}` })),
);

/**
 * What `cut` reports beyond scanning and parsing that starts at what it cuts and covers the name.
 */
function reportedAtCut({ text, from, at }: Cut): readonly string[] {
  const program = stdProgramOf({ 'main.ista': text });
  checkedAfterStd(program);
  const { diagnostics } = diagnosedAt(program, 'main.ista');
  return diagnostics
    .filter(({ code, span }) => code >= 3000 && span.start >= from && span.start <= at)
    .filter(({ span }) => span.end >= at)
    .map(
      ({ code, message }) => `${code} ${message} in ${JSON.stringify(text.slice(from, at + 8))}`,
    );
}

describe('a name cut short', () => {
  it('is reported by the parser alone', { timeout: slowTestTimeout }, () => {
    fc.assert(
      fc.property(fc.constantFrom(...cuts), (cut) => {
        expect(reportedAtCut(cut), cut.site).toEqual([]);
      }),
      { numRuns: 300 },
    );
  });
});

describe('a dot reading on into the next line', () => {
  it('names a qualified type there, so no cut is made of it', () => {
    const text = 'fn f() -> (\n  String\n  Int\n  Array<Int>\n):\n  ("a", 1, [1])\n';
    const cut = cutsOf(text).find(({ text: cutText, at }) =>
      cutText.slice(at - 4).startsWith('Int.\n  Array'),
    );
    expect(cut).toBeUndefined();
  });
});

describe('a name cut short where compile time computes', () => {
  it('is reported by the parser alone in a top-level constant', () => {
    expect(reported('const x = Int.\n').codes).toEqual([2001]);
  });
});

describe('a parameter whose pattern is cut short', () => {
  it.each([
    ["a lambda's struct pattern", 'struct Pair { a: Int }\nconst f = fn(Pair.{a}): a\n'],
    ["a lambda's name pattern", 'const f = fn(Int.) -> Int: 1\n'],
    ["a function's struct pattern", 'struct Pair { a: Int }\nfn f(Pair.{a}) -> Int: a\n'],
    ["a function's name pattern", 'fn f(Int.) -> Int: 1\n'],
  ])('is reported by the parser alone: %s', (_, main) => {
    expect(reported(main).codes).toEqual([2001]);
  });
});

describe('a pattern whose type is cut short', () => {
  it("binds its names at the error type, so an or-pattern's alternatives still agree", () => {
    const cut = cuts.find(({ text, from, at }) => text.slice(from, at + 1) === 'B.{');
    expect(cut).toBeDefined();
    expect(cut === undefined ? [] : reportedAtCut(cut)).toEqual([]);
  });
});

describe('a name a namespace does not export', () => {
  it.each([
    ['read', 'time.missing'],
    ['called', 'time.missing()'],
  ])('is reported by the binder alone, %s', (_, use) => {
    const main = `import * as time from '/std/time'\nfn f():\n  drop ${use}\n`;
    expect(reported(main)).toEqual(reportedOnce(4009, 'missing'));
  });

  it.each([
    ['read', 'time?.now'],
    ['called', 'time?.now()'],
    ['cut short', 'time?.'],
  ])('reads a namespace before ?. as a value, which it is not: %s', (_, use) => {
    const main = `import * as time from '/std/time'\nfn f():\n  drop ${use}\n`;
    expect(reported(main).codes).toContain(5011);
  });
});

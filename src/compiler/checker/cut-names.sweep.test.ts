/**
 * A name cut short, as code being typed leaves one: a dot no name follows yet, after the name of a
 * type, a pattern or a literal (`Pair.{a}`), or after a member's target (`p.`). The parser reports
 * the missing name, and nothing more is reported at it: a name naming nothing was reported where it
 * was written, so what reads it fails silently. Each cut is made in a corpus program, and kept only
 * where the parser reports at it: a dot may read on across a line break into the next name (§2.1),
 * which makes a qualified name, not a cut. A name a namespace doesn't export is the binder's to
 * report alike.
 *
 * The corpus makes some ten thousand cuts; the sweep checks a stable sample of them, by the hash of
 * where each cuts (test/conformance/harness/sample.ts), compiled as one batch, so the std modules
 * are checked once for every cut.
 */

import { describe, expect, it } from 'vitest';
import { batchOf } from '../../../test/conformance/harness/batch.ts';
import { sampleOf } from '../../../test/conformance/harness/sample.ts';
import { runPrograms } from '../../../test/conformance/harness/tree.ts';
import { longTestTimeout } from '../../../test/timeouts.ts';
import type { ModuleDiagnostics } from '../module-diagnostics.ts';
import { parseText } from '../parser/parse.test-kit.ts';
import { lastName } from '../syntax/tree/node.ts';
import { spanIn } from '../syntax/tree/positions.ts';
import { nodesUnder } from '../syntax/tree/traversal.ts';

/**
 * A corpus program with one name cut short: `from` starts what the dot follows, `at` is the name.
 */
interface Cut {
  readonly text: string;
  readonly from: number;
  readonly at: number;
}

/** `text` parsed as module `main.ista`. */
/**
 * Every cut of `text` the parser reports: a dot after each named type's and pattern's name, each
 * member's name dropped.
 */
function cutsOf(text: string): readonly Cut[] {
  return candidateCutsOf(text).filter(parserReportsAt);
}

function candidateCutsOf(text: string): readonly Cut[] {
  const tree = parseText(text);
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
  return parseText(text).diagnostics.some(
    ({ span }) => span.start >= at && text.slice(at, span.start).trim() === '',
  );
}

/** Each cut, with the corpus program it cuts and where, which a failure names. */
const cuts = runPrograms.flatMap(({ name, text }) =>
  cutsOf(text).map((cut) => ({ ...cut, site: `${name}@${cut.at}` })),
);

/** One in how many cuts the sweep checks: some three hundred of the corpus's ten thousand. */
const cutsSampledOneIn = 32;

/** Each of `cuts` with its diagnostics, its program a module of one batch of them all. */
function diagnosedCuts<Each extends Cut>(
  of: readonly Each[],
): readonly { readonly cut: Each; readonly diagnostics: ModuleDiagnostics['diagnostics'] }[] {
  const batch = batchOf(Object.fromEntries(of.map((cut, index) => [`cut${index}`, cut.text])));
  return of.map((cut, index) => ({
    cut,
    diagnostics: batch.diagnostics(`cut${index}`).diagnostics,
  }));
}

/**
 * What `cut` reports beyond scanning and parsing that starts at what it cuts and covers the name,
 * of its `diagnostics`.
 */
function reportedAtCut(
  { text, from, at }: Cut,
  diagnostics: ModuleDiagnostics['diagnostics'],
): readonly string[] {
  return diagnostics
    .filter(({ code, span }) => code >= 3000 && span.start >= from && span.start <= at)
    .filter(({ span }) => span.end >= at)
    .map(
      ({ code, message }) => `${code} ${message} in ${JSON.stringify(text.slice(from, at + 8))}`,
    );
}

describe('a name cut short', () => {
  it('is reported by the parser alone', { timeout: longTestTimeout }, () => {
    const sampled = sampleOf(
      cuts.map(({ site }) => site),
      cutsSampledOneIn,
    );
    const checked = cuts.filter(({ site }) => sampled.has(site));
    expect(
      diagnosedCuts(checked).flatMap(({ cut, diagnostics }) =>
        reportedAtCut(cut, diagnostics).map((each) => `${cut.site}: ${each}`),
      ),
    ).toEqual([]);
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

describe('a pattern whose type is cut short', () => {
  it("binds its names at the error type, so an or-pattern's alternatives still agree", () => {
    const cut = cuts.find(({ text, from, at }) => text.slice(from, at + 1) === 'B.{');
    expect(cut).toBeDefined();
    expect(
      diagnosedCuts(cut === undefined ? [] : [cut]).flatMap(({ cut: each, diagnostics }) =>
        reportedAtCut(each, diagnostics),
      ),
    ).toEqual([]);
  });
});

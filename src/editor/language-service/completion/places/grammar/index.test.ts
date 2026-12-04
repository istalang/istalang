/**
 * Completion where a statement or an operand starts offers the words the grammar takes there, and
 * only those: over the corpus's statements and declared values, each word offered, written at the
 * cursor, is read by the parser without an error at it, and each keyword the parser reads there so
 * is offered. A contextual word is a name wherever a keyword isn't, so the parser reads any; those
 * the parser starts something with are offered by type, as its tables and completion share one list
 * of them (syntax/tokens/words/grammar-words.ts). What a word needs around it (a loop, an async
 * body, a function's body, an open `if`) and what a name must be (a function, a variable, a label)
 * are cases of their own.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { runPrograms } from '../../../../../../test/corpus/programs.ts';
import { slowTestTimeout } from '../../../../../../test/timeouts.ts';
import { completionNamesAt } from '../../../../../../test/written-types.test-kit.ts';
import { parserDiagnostics } from '../../../../../compiler/parser/diagnostics.ts';
import { parse, scan } from '../../../../../compiler/parser/parse.ts';
import { keywords } from '../../../../../compiler/syntax/tokens/words/keywords.ts';
import { spanIn } from '../../../../../compiler/syntax/tree/positions.ts';
import { nodesUnder } from '../../../../../compiler/syntax/tree/traversal.ts';
import { createSourceText } from '../../../../../foundation/text/source-text.ts';
import { type MainProgram, mainProgram } from '../../../language-service.test-kit.ts';
import { completionsAt } from '../../index.ts';
import { ifClauseWords, wordNeeds } from './words.ts';

/** A position in a program's text where a statement or an operand starts. */
interface Site {
  /** The program's name, for a failure to say where the site is. */
  readonly name: string;
  readonly text: string;
  readonly offset: number;
  /** Text written after an offered word, so the line holds what followed the cursor. */
  readonly after: string;
}

/** A corpus program's name, text and tree. */
type Parsed = Pick<MainProgram, 'tree'> & { readonly name: string; readonly text: string };

/** A line of its own before each statement standing first on its line, indented alike. */
function statementSites({ name, text, tree }: Parsed): readonly Site[] {
  return nodesUnder(tree, tree.root).flatMap((node) => {
    if (node.kind !== 'Block') {
      return [];
    }
    return node.statements.flatMap((statement) => {
      const { start } = spanIn(tree, statement.span);
      const lineStart = text.lastIndexOf('\n', start - 1) + 1;
      const indent = text.slice(lineStart, start);
      return indent.trim() === ''
        ? [
            {
              name,
              text: `${text.slice(0, start)}\n${indent}${text.slice(start)}`,
              offset: start,
              after: '',
            },
          ]
        : [];
    });
  });
}

/** The start of each declared value, the word written before the value already there. */
function operandSites({ name, text, tree }: Parsed): readonly Site[] {
  return nodesUnder(tree, tree.root).flatMap((node) =>
    node.kind === 'VariableDeclaration'
      ? [{ name, text, offset: spanIn(tree, node.initializer.span).start, after: ' ' }]
      : [],
  );
}

/** Where `site` is, for a failure to say: its program, offset and line, the cursor marked. */
function siteText({ name, text, offset }: Site): string {
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
  const lineEnd = text.indexOf('\n', offset);
  return `${name}@${offset} ${text.slice(lineStart, offset)}‸${text.slice(offset, lineEnd)}`;
}

/**
 * The errors a parser reports where a token can't stand: the one it found, an item or a modifier
 * misplaced.
 */
const refusals = new Set(
  [
    parserDiagnostics.expected,
    parserDiagnostics.topLevelStatement,
    parserDiagnostics.declarationInBlock,
    parserDiagnostics.misplacedModifier,
  ].map(({ code }) => code),
);

/**
 * The errors a parser reports where an item a word starts can't stand, wherever it reports them: a
 * struct comprehension before its literal's last item.
 */
const misplacements = new Set([parserDiagnostics.structComprehensionLast.code]);

/** What the parser reports of `text`. */
function reportedIn(text: string) {
  const source = createSourceText('main.ista', text);
  return parse(source, scan(source)).diagnostics;
}

/** How many misplaced items `reported` holds. */
function misplacedAmong(reported: ReturnType<typeof reportedIn>): number {
  return reported.filter(({ code }) => misplacements.has(code)).length;
}

/**
 * Whether the parser reads `word` written at `site` with no error where it stands, nor an item it
 * starts misplaced: no more than the `misplaced` the site's own text holds.
 */
function takes({ text, offset, after }: Site, word: string, misplaced: number): boolean {
  const reported = reportedIn(text.slice(0, offset) + word + after + text.slice(offset));
  const refused = reported.some(({ code, span }) => refusals.has(code) && span.start === offset);
  return !refused && misplacedAmong(reported) <= misplaced;
}

/** The words completion offers only where the code around gives them meaning. */
const situational: ReadonlySet<string> = new Set([...Object.keys(wordNeeds), ...ifClauseWords]);

/**
 * What `site` gets wrong either way: a word offered there that the parser refuses, and a keyword
 * the parser takes there that isn't offered, but for one offered by its surroundings.
 */
function misofferedWords(site: Site): readonly string[] {
  const { program, module } = mainProgram(site.text);
  const offered = completionsAt(program, module, site.offset)
    .items.filter(({ kind }) => kind === 'keyword')
    .map(({ name }) => name);
  const misplaced = misplacedAmong(reportedIn(site.text));
  const missing = keywords.filter(
    (word) => !(offered.includes(word) || situational.has(word)) && takes(site, word, misplaced),
  );
  return [
    ...offered.filter((word) => !takes(site, word, misplaced)).map((word) => `${word} refused`),
    ...missing.map((word) => `${word} not offered`),
  ];
}

describe('completion offers the words the grammar takes where it stands', () => {
  const programs = runPrograms.map(({ name, text }) => ({
    name,
    text,
    tree: mainProgram(text).tree,
  }));
  const statements = programs.flatMap(statementSites);
  const operands = programs.flatMap(operandSites);

  it('at the statements of the corpus', { timeout: slowTestTimeout }, () => {
    fc.assert(
      fc.property(fc.constantFrom(...statements), (site) => {
        expect(misofferedWords(site), siteText(site)).toEqual([]);
      }),
      { numRuns: 40 },
    );
  });

  it('at the declared values of the corpus', { timeout: slowTestTimeout }, () => {
    fc.assert(
      fc.property(fc.constantFrom(...operands), (site) => {
        expect(misofferedWords(site), siteText(site)).toEqual([]);
      }),
      { numRuns: 40 },
    );
  });

  it.each([
    ['computed/recursive-match.ista', 'const tree: TreeData<Tree> ='],
    ['computed/form-schema.ista', 'const invalidOrder: Order ='],
  ])("at an indented value's first entry with entries below, in %s", (name, declared) => {
    const site = operands.find(
      (each) => each.name === name && each.text.slice(0, each.offset).trimEnd().endsWith(declared),
    );
    expect(site && misofferedWords(site)).toEqual([]);
  });

  it("at a declared value a select opens, whose word and `:` read as an indented value's type", () => {
    const text = [
      'ista fn tryTake(s: Slot<Int>) -> Int:',
      '  const got: Int? = select:',
      '    case s.read() as value:',
      '      value',
      '    else:',
      '      none',
      '  got ?? 0',
      '',
    ].join('\n');
    const site = { name: 'main.ista', text, offset: text.indexOf('select'), after: ' ' };
    expect(misofferedWords(site)).toEqual([]);
  });
});

it("offers a module's item words once each, only those a printed head starts with", () => {
  expect(completionNamesAt('‸')).toEqual([
    'import',
    'export',
    'struct',
    'enum',
    'trait',
    'shape',
    'type',
    'extern',
    'shared',
    'const',
    'fn',
    'live',
    'ista',
    'async',
  ]);
});

describe('completion asks what encloses a position', () => {
  it.each([
    [
      'a loop in the function',
      ['fn f():', '  for i in [1]:', '    if i == 1:', '      ‸', '  1'],
      ['break', 'continue'],
      [],
    ],
    [
      'a loop around a lambda',
      ['fn f():', '  while true:', '    const g = fn(): { ‸ }', '  1'],
      [],
      ['break', 'continue'],
    ],
    ['an async lambda', ['fn f():', '  const g = async fn(): ‸', '  1'], ['await'], []],
    [
      'a block, which awaits and has no return (§6.5)',
      ['fn run(f: fn()): f()', 'fn f():', '  run {', '    ‸', '  }', '  1'],
      ['await'],
      ['return'],
    ],
    [
      'a lambda in an async body',
      ['ista async fn f() -> Int:', '  const g = fn(): ‸', '  1'],
      [],
      ['await'],
    ],
    ['a default', ['fn g(a = ‸'], ['true', 'not', 'select', 'new'], ['await', 'let']],
    ['a field default', ['struct S { a = ‸ }'], ['true', 'not', 'select', 'new'], ['await', 'let']],
    ['a context constant', ['ista const c = ‸'], ['select', 'new'], ['await', 'let']],
    ['a top-level constant', ['const c = ‸'], ['true', 'not'], ['await', 'select', 'new']],
    [
      'a loop over fields',
      ['fn f(s: struct{a: Int}):', '  for k, v in ...s:', '    ‸', '  1'],
      ['break', 'continue'],
      [],
    ],
    ["a function's body", ['fn f():', '  let x = ‸', '  1'], ['select', 'new'], ['await']],
    ["a function body's top", ['fn f():', '  ‸', '  1'], ['transient'], []],
    [
      "a lambda body's top, after a transient",
      ['fn f():', '  const g = fn(): {', '    transient let a = 0', '    ‸', '  }', '  1'],
      ['transient'],
      [],
    ],
    ['a statement after another', ['fn f():', '  const a = 1', '  ‸', '  1'], [], ['transient']],
    ['a nested block', ['fn f(c: Bool):', '  if c:', '    ‸', '  1'], [], ['transient']],
    [
      'a statement an annotation above opens',
      ['ista async fn f():', '  @Waypoint{"step"}', '  ‸', '  1'],
      ['let', 'const', 'return'],
      [],
    ],
  ])('%s', (_title, lines, offered, notOffered) => {
    const offers = completionNamesAt(...lines);
    expect(offers).toEqual(expect.arrayContaining(offered));
    expect(offers.filter((name) => notOffered.includes(name))).toEqual([]);
  });

  it.each([
    [
      'a loop around a lambda',
      ['fn f():', '  outer: for i in [1]:', '    const g = fn(): { break ‸ }', '  1'],
      [],
    ],
    [
      'a labelled loop across an inner block',
      ['fn f():', '  outer: while true:', '    if true:', '      break ‸', '  1'],
      ['outer'],
    ],
  ])('labels through %s', (_title, lines, labels) => {
    expect(completionNamesAt(...lines)).toEqual(labels);
  });
});

const pair = ['struct Pair:', '  first: Int', ''];

describe('completion where a name is declared', () => {
  it.each([
    ['a local function', ['fn f():', '  fn ‸', '  1'], []],
    ["a function's later parameter", ['fn g(a: Int, ‸'], []],
    ["a lambda's first parameter", ['fn f():', '  const g = fn(‸'], []],
    ["a function's first parameter", ['fn g(‸'], ['self']],
    ["a trait's function's first parameter", ['trait T:', '  fn g(‸'], ['self']],
    ["a local function's first parameter", ['fn f():', '  fn local(‸'], []],
    ["a static function's first parameter", [...pair, 'fn Pair.zero(‸'], []],
    ["a static function's name, its type written", [...pair, 'fn Pair. ‸'], []],
    ["a trait's function's name", ['trait T:', '  fn ‸'], ['Self']],
    ["a getter's name", ['fn get ‸'], []],
    ["a getter's first parameter", ['fn get g(‸'], ['self']],
  ])('%s', (_title, lines, offered) => {
    expect(completionNamesAt(...lines)).toEqual(offered);
  });
});

it("completion offers traits and a condition's words in a bound's type arguments (proposal 22, Rule 3)", () => {
  const offers = completionNamesAt(
    'trait Shape:',
    '  fn area(self: Self) -> Float',
    'fn g<T: Array<‸',
  );
  expect(offers).toEqual(expect.arrayContaining(['Int', 'Array', 'Shape', 'within', 'exactly']));
});

it("completion offers types, not traits or a condition's words, in a parameter type's arguments", () => {
  const offers = completionNamesAt(
    'trait Shape:',
    '  fn area(self: Self) -> Float',
    'fn g(a: Array<‸',
  );
  expect(offers).toEqual(expect.arrayContaining(['Int', 'Array']));
  expect(offers).not.toEqual(expect.arrayContaining(['Shape']));
  expect(offers).not.toContain('within');
});

it.each([
  ['after `any(`', 'fn f(p: any(‸'],
  ["in an `any(…)`'s meet", 'fn f(p: any(Named & ‸'],
  ['after `extends`', 'fn f<T: extends ‸'],
])('completion offers traits, shapes and struct types %s (proposal 22, Rule 1)', (_title, line) => {
  const offers = completionNamesAt(
    'trait Named:',
    '  fn name(self: Self) -> String',
    'shape Sized { size: Int }',
    'struct Point { x: Int }',
    line,
  );
  expect(offers).toEqual(expect.arrayContaining(['Named', 'Sized', 'Point']));
});

it("completion offers a static's types where its type is written before its name", () => {
  const offers = completionNamesAt(
    ...pair,
    'fn first(p: Pair) -> Int: p.first',
    'fn Pa‸ir.zero() -> Int: 1',
  );
  expect(offers).toEqual(expect.arrayContaining(['Pair', 'Int']));
  expect(offers).not.toContain('first');
});

it("completion offers an operand after a comprehension's `in` inside a template's value", () => {
  const offers = completionNamesAt(
    'fn f(xs: Array<Int>):',
    '  const s = `${[for x in ‸: x]}`',
    '  1',
  );
  expect(offers).toEqual(expect.arrayContaining(['xs', 'not']));
  expect(offers).not.toContain('in');
});

it.each([
  ["another template's value", ['fn f(b: Bool):', '  const s = `${b}:${not ‸}`', '  1']],
  ['a line', ['fn f(b: Bool):', '  const t = b', '  const s = `${not ‸}`', '  1']],
])(
  "completion offers an operand after `not` opening a template's value, past %s",
  (_title, lines) => {
    const offers = completionNamesAt(...lines);
    expect(offers).toEqual(expect.arrayContaining(['b', 'not']));
    expect(offers).not.toContain('in');
  },
);

describe('completion offers `elif` and `else` after an `if` chain still open', () => {
  it.each([
    ['a declared value', ['fn f(n: Bool) -> Int:', '  const x = if n:', '    1', '  ‸', '  0']],
    ['a returned value', ['fn f(n: Bool) -> Int:', '  return if n:', '    1', '  ‸', '  0']],
    [
      'an assigned value',
      ['fn f(n: Bool) -> Int:', '  let x = 0', '  x = if n:', '    1', '  ‸', '  0'],
    ],
  ])('ending %s', (_title, lines) => {
    expect(completionNamesAt(...lines)).toEqual(expect.arrayContaining(['elif', 'else']));
  });

  it("but not after one inside a block's last statement", () => {
    const nested = ['fn f(n: Bool) -> Int:', '  if n:', '    1', '  else:', '    if n:', '      2'];
    expect(completionNamesAt(...nested, '  ‸', '  0')).not.toContain('else');
  });
});

describe('completion after `&` offers what may be referenced', () => {
  it('a reference parameter, its `&` written in parentheses too', () => {
    const offered = completionNamesAt(
      'fn bump(n: &Int):',
      '  n += 1',
      'fn f(m: (&Int)):',
      '  bump(&‸',
    );
    expect(offered).toContain('m');
  });

  it("a shared struct's handle, `const` too, or what holds one, whose cells the place reaches (§7.3)", () => {
    const offered = completionNamesAt(
      'shared struct Counter { n: Int }',
      'struct Holder { counter: Counter }',
      'struct Plain { n: Int }',
      'fn bump(n: &Int):',
      '  n += 1',
      'fn f(counter: Counter, holder: Holder, counters: Array<Counter>, plain: Plain):',
      '  const held = counter',
      '  bump(&‸',
    );
    expect(offered).toEqual(expect.arrayContaining(['counter', 'held', 'holder', 'counters']));
    expect(offered).not.toContain('plain');
  });
});

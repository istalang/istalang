/** The slash has two lexical goals. Regex contents, including brackets and comments, stay opaque. */
import { expect, it } from 'vitest';
import { parserDiagnostics } from '../parser/diagnostics.ts';
import { parse } from '../parser/parse.ts';
import { lexemes, losslessnessViolations, scanText } from './scan.test-kit.ts';

it('scans divisions next to literals and loses only the delimiter escape', () => {
  const source = String.raw`x / /a[ /]\/\d+/im.test(s)`;
  expect(lexemes(scanText(source)).map((t) => [t.kind, t.kind === 'regex' ? t.value : ''])).toEqual(
    [
      ['identifier', ''],
      ['/', ''],
      ['regex', '(?im)a[ /]/\\d+'],
      ['.', ''],
      ['identifier', ''],
      ['(', ''],
      ['identifier', ''],
      [')', ''],
    ],
  );
});

it('keeps adjacent regex items and a deeper division distinct', () => {
  const source = '[\n  /a/\n  /b/\n    / count\n]';
  expect(lexemes(scanText(source)).map((t) => t.kind)).toEqual([
    '[',
    'regex',
    'regex',
    '/',
    'identifier',
    ']',
  ]);
});

it.each([
  ['/[/]/', '[/]'],
  ['/[[:digit:]/]/', '[[:digit:]/]'],
  ['/[[:^alpha:]/]/', '[[:^alpha:]/]'],
  ['/[]/]/', '[]/]'],
  ['/[^]/]/', '[^]/]'],
  ['/[[]/', '[[]'],
  ['/[a[:]b/', '[a[:]b'],
  [String.raw`/a\\/`, 'a\\\\'],
  ['/=/', '='],
  ['/}/', '}'],
])('scans %s', (source, value) => {
  expect(lexemes(scanText(source))).toMatchObject([{ kind: 'regex', value }]);
});

it('scans interpolation code with its own slash context', () => {
  expect(scanText('`x${/}/.test(s)}`').tokens[0]).toMatchObject({
    kind: 'template',
    values: [
      {
        tokens: [
          { kind: 'regex', value: '}' },
          { kind: '.' },
          { kind: 'identifier' },
          { kind: '(' },
          { kind: 'identifier' },
          { kind: ')' },
          { kind: 'end' },
        ],
      },
    ],
  });
});

it('diagnoses unsupported flags, duplicated flags and an unterminated pattern', () => {
  expect(scanText('/a/g').diagnostics[0]?.message).toContain('findAll or replaceAll');
  for (const source of ['/a/y', '/a/ii', '/abc\nnext']) {
    expect(scanText(source).diagnostics).toHaveLength(1);
  }
});

it.each([
  ['xs[12\n/3]', ['identifier', '[', 'integer', '/', 'integer', ']']],
  ['xs?.[12\n/3]', ['identifier', '?.', '[', 'integer', '/', 'integer', ']']],
  ['xs[[/x/]\n/2]', ['identifier', '[', '[', 'regex', ']', '/', 'integer', ']']],
  ['{\n a\n / b/\n}', ['{', 'identifier', 'regex', '}']],
  [
    '0..10 by /x/.pattern.length()',
    [
      'integer',
      '..',
      'integer',
      'identifier',
      'regex',
      '.',
      'identifier',
      '.',
      'identifier',
      '(',
      ')',
    ],
  ],
  ['by / 3', ['identifier', '/', 'integer']],
  ['x.by / 3', ['identifier', '.', 'identifier', '/', 'integer']],
])('uses the lexical region of %s', (source, kinds) => {
  const scanned = scanText(source);
  expect(scanned.diagnostics).toEqual([]);
  expect(lexemes(scanned).map((t) => t.kind)).toEqual(kinds);
});
it('keeps division on a new line of a single interpolation expression', () => {
  const source = '`${12\n/ 3}`';
  const scanned = scanText(source);
  expect(scanned.diagnostics).toEqual([]);
  expect(scanned.tokens[0]).toMatchObject({
    kind: 'template',
    values: [
      { tokens: [{ kind: 'integer' }, { kind: '/' }, { kind: 'integer' }, { kind: 'end' }] },
    ],
  });
});

it('keeps regex content opaque across a speculative comparison and a template boundary', () => {
  const source = '`${a < B > /[}](#(}/.pattern}` # visible';
  const scanned = scanText(source);
  expect(scanned.diagnostics).toEqual([]);
  expect(losslessnessViolations(scanned)).toEqual([]);
  expect(scanned.comments.map((c) => source.slice(c.span.start, c.span.end))).toEqual([
    '# visible',
  ]);
  const [template] = scanned.tokens;
  expect(
    template?.kind === 'template' && template.values[0]?.tokens.find((t) => t.kind === 'regex'),
  ).toMatchObject({ kind: 'regex', value: '[}](#(}' });
});

it('bounds repeated comparison probes across nested templates and overlapping patterns', () => {
  const nested = `${'`${a<B> /x/ '.repeat(55)}\`end\`${'}`'.repeat(55)}`;
  const divisions = Array.from({ length: 2048 }, () => 'v<T> / "["').join(' + ');
  for (const source of [nested, divisions]) {
    const scanned = scanText(source);
    expect(scanned.diagnostics).toEqual([]);
    expect(losslessnessViolations(scanned)).toEqual([]);
  }
});

it.each(['2', '_final'])('keeps %s as the last divisor after type arguments', (name) => {
  const scanned = scanText(`value<Int>/6/${name}`);
  expect(scanned.diagnostics).toEqual([]);
  expect(lexemes(scanned).filter((token) => token.kind === '/')).toHaveLength(2);
});

it('takes glued flag letters as part of the comparison operand before validating them', () => {
  const scanned = scanText('value<Int> / x /y');
  expect(scanned.tokens.at(-2)).toMatchObject({ kind: 'regex', value: ' x ' });
  expect(
    scanned.diagnostics.map((diagnostic) =>
      scanned.source.text.slice(diagnostic.span.start, diagnostic.span.end),
    ),
  ).toEqual(['y']);
});

it.each(['/ b/', '/ ]/', '/ [}]/', '/ #]/'])(
  'restores the declaration after an open index, keeping %s opaque',
  (literal) => {
    const recovered = `fn ok():\n  a\n  ${literal}\nfn tail(): 1\n`;
    const prefix = 'fn bad(): xs[\n';
    const baseline = scanText(recovered);
    const broken = scanText(prefix + recovered);
    expect(losslessnessViolations(broken)).toEqual([]);
    const suffix = broken.tokens.filter((t) => t.span.start >= prefix.length);
    expect(
      suffix.map((t) => ({
        ...t,
        span: { start: t.span.start - prefix.length, end: t.span.end - prefix.length },
      })),
    ).toEqual(baseline.tokens);
    const tree = parse(broken.source, broken);
    expect(tree.root.items.map((item) => item.kind)).toEqual([
      'FunctionDeclaration',
      'FunctionDeclaration',
      'FunctionDeclaration',
    ]);
    expect(tree.diagnostics.filter((d) => d.span.start >= prefix.length)).toEqual([]);
    expect(tree.diagnostics.map((d) => d.code)).toContain(parserDiagnostics.unclosedBracket.code);
  },
);

const damaged = 'fn bad(): xs[\n';
const divided = 'fn divided(xs: Array<Int>, by: Int):\n  xs[12\n  /3] / by\n';
const regexStatement = 'fn pattern():\n  a\n  / ]/\n';

it.each([
  [divided, damaged, regexStatement],
  [damaged, divided],
  [damaged, `${divided}  / ]/\n`],
  [damaged, divided, regexStatement],
  [damaged, regexStatement, divided],
  [damaged, divided, damaged, regexStatement],
  [damaged, regexStatement, damaged, divided],
])('retains the independent slash goals of recovered declarations (%#)', (...declarations) => {
  const text = declarations.join('');
  const scanned = scanText(text);
  const tree = parse(scanned.source, scanned);
  expect(
    lexemes(scanned).map((token) => [token.kind, text.slice(token.span.start, token.span.end)]),
  ).toEqual(
    declarations.flatMap((decl) =>
      lexemes(scanText(decl)).map((token) => [
        token.kind,
        decl.slice(token.span.start, token.span.end),
      ]),
    ),
  );
  const damagedOffsets = declarations.flatMap((decl, index) =>
    decl === damaged ? [declarations.slice(0, index).join('').length] : [],
  );
  const outsideDamage = tree.diagnostics.filter(
    (d) =>
      !damagedOffsets.some(
        (start) => d.span.start >= start && d.span.start < start + damaged.length,
      ),
  );
  expect(outsideDamage).toEqual([]);
  expect(tree.root.items.map((item) => item.kind)).toEqual(
    declarations.map(() => 'FunctionDeclaration'),
  );
});

it('resumes successive declarations when regex text also looks like a multiline literal', () => {
  const text =
    'fn first(): xs[\nfn one():\n  a\n  / """/\nfn second(): xs[\nfn two():\n  b\n  / ]/\n';
  const scanned = scanText(text);
  expect(scanned.diagnostics).toEqual([]);
  expect(losslessnessViolations(scanned)).toEqual([]);
  expect(
    scanned.tokens
      .filter((t) => t.kind === 'regex')
      .map((t) => text.slice(t.span.start, t.span.end)),
  ).toEqual(['/ """/', '/ ]/']);
  const tree = parse(scanned.source, scanned);
  expect(
    tree.root.items
      .filter((item) => item.kind === 'FunctionDeclaration')
      .map((decl) => decl.name.text),
  ).toEqual(['first', 'one', 'second', 'two']);
});

/**
 * Parsing indented values (proposal 5 §1): every opening token ('=', 'return', an entry's ':',
 * an item's '-'), anonymous and named 'T:' / 'new T:' forms, every entry and item shape,
 * alignment of '- key: value' siblings, one parse whatever the expected type, and the entries a
 * value's form leaves out. The places and forms the grammar refuses are conformance tests
 * (test/conformance/03-literals-and-values/02-indented-values/).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { StructDeclaration } from '../../../../syntax/declarations/structs.ts';
import type { VariableDeclaration } from '../../../../syntax/statements/index.ts';
import {
  dump,
  errorNodes,
  spanViolations,
  strayBodies,
} from '../../../../syntax/tree/tree.test-kit.ts';
import { lines, parseText } from '../../../parse.test-kit.ts';

function moduleProblems(text: string): readonly string[] {
  const tree = parseText(text);
  return [
    ...tree.diagnostics.map((diagnostic) => `${diagnostic.code}: ${diagnostic.message}`),
    ...spanViolations(tree, tree.root),
    ...strayBodies(tree),
    ...errorNodes(tree, tree.root).map((node) => `error node ${node.kind}`),
  ];
}

function initializerDump(header: string, body: string): string {
  const tree = parseText(`${header}\n${body}`);
  const declaration = tree.root.items[0] as VariableDeclaration;
  return `${moduleProblems(`${header}\n${body}`).join('|')}:${dump(tree, declaration.initializer)}`;
}

describe('indented value openings (§1)', () => {
  it.each([
    [
      'const with expected type, named type T:, and both',
      lines(
        'const a: Config =',
        '  retries: 3',
        '  region: "eu"',
        'const b = Config:',
        '  retries: 3',
        'const c: Config = Config:',
        '  retries: 3',
      ),
    ],
    [
      'let, const and a discarded value inside a function',
      lines(
        'fn f():',
        '  let a: Config =',
        '    retries: 3',
        '  const b = Config:',
        '    retries: 5',
        '  _ = Config:',
        '    retries: 1',
      ),
    ],
    [
      'assignment to variable, field, index and shared struct dereference',
      lines(
        'fn f():',
        '  c =',
        '    retries: 3',
        '  s.config = Config:',
        '    retries: 4',
        '  xs[0] =',
        '    - 1',
        '    - 2',
        '  *u =',
        '    count: 10',
      ),
    ],
    [
      'field defaults in a struct declaration',
      lines(
        'struct Service:',
        '  name: String',
        '  retry: Retry =',
        '    times: 3',
        '    backoffMs: 200',
        '  fallback = Retry:',
        '    times: 1',
        '    backoffMs: 50',
      ),
    ],
    [
      'return with anonymous block, T:, and new T:',
      lines(
        'fn a() -> Config:',
        '  return',
        '    retries: 3',
        '    region: "eu"',
        'fn b() -> Pair<Int, String>:',
        '  return Pair<Int, String>:',
        '    first: 1',
        '    second: "x"',
        'fn c() -> Counter:',
        '  return new Counter:',
        '    n: 0',
      ),
    ],
    [
      'qualified names, generic types, and new T:',
      lines(
        'const a = m.Service:',
        '  name: "api"',
        'const b = Decision.Rejected:',
        '  by: "legal"',
        '  reason: "late"',
        'const c = Pair<Int, String>:',
        '  first: 1',
        '  second: "ok"',
        'const f = new Shared<Int>:',
        '  value: 42',
      ),
    ],
  ])('parses %s cleanly into a well-nested tree', (_name, text) => {
    expect(moduleProblems(text)).toEqual([]);
  });

  it('keeps a struct field without "=" as an indented field block (Fields), not a default value', () => {
    const text = lines(
      'struct Service:',
      '  retry:',
      '    times: Int',
      '    backoffMs: Int',
      '  defaultRetry =',
      '    times: 3',
      '    backoffMs: 200',
    );
    expect(moduleProblems(text)).toEqual([]);
    const tree = parseText(text);
    const declaration = tree.root.items[0] as StructDeclaration;
    const [typeField, defaultField] = declaration.fields;
    expect(typeField?.kind === 'DeclaredField' && typeField.type?.kind).toBe('Fields');
    expect(typeField?.kind === 'DeclaredField' && typeField.defaultValue).toBeUndefined();
    expect(defaultField?.kind === 'DeclaredField' && defaultField.type).toBeUndefined();
    expect(defaultField?.kind === 'DeclaredField' && defaultField.defaultValue).toBeDefined();
  });
});

describe('entries, items, alignment and continuation (§1)', () => {
  it.each([
    [
      'named keys, shorthand names, comma-separated entries on one line, and spreads',
      lines(
        'const api = Service:',
        '  ...base',
        '  name',
        '  host, port',
        '  times: 3, backoffMs: 200',
      ),
    ],
    [
      "a map's quoted keys, a reserved word and a screaming snake name among them, and spreads",
      lines(
        'const env: Map<String, String> =',
        '  ...base',
        '  "LOG_LEVEL": "debug"',
        '  "x-region": "eu", "for": "x"',
        "  'single': 'quoted'",
      ),
    ],
    [
      'nested entry blocks (key: and key: T: and key: new T:) and struct comprehension last',
      lines(
        'const api = Service:',
        '  retry:',
        '    times: 3',
        '    backoffMs: 200',
        '  backup: Retry:',
        '    times: 1',
        '    backoffMs: 50',
        '  cell: new Shared<Int>:',
        '    value: 7',
        '  for field, node in ...rest: [field]: node.value',
      ),
    ],
    [
      'array items (- value, - ...spread, - -1, - alone, - T:, - new T:)',
      lines(
        'const matrix =',
        '  - 1',
        '  - -1',
        '  - ...middle',
        '  - [2, 3]',
        '  -',
        '    - 4',
        '    - 5',
        '  - Point:',
        '      x: 1',
        '      y: 2',
        '  - new Counter:',
        '      n: 9',
      ),
    ],
    [
      '- key: value opening an anonymous keyed value whose other entries align with key',
      lines(
        'const services =',
        '  - name: "api"',
        '    port: 80',
        '    retry:',
        '      times: 3',
        '      backoffMs: 200',
        '    enabled',
        '  - "id": "worker"',
        '    "port": "90"',
        '  - name: "cron"',
      ),
    ],
    [
      'comments and blank lines anywhere, and expressions continuing in brackets and templates',
      lines(
        'fn build(a: Int, b: Int) -> Service:',
        '  # before return',
        '  return Service: # after colon',
        '    # leading comment',
        '',
        '    name: `service-${a',
        '      + b}`',
        '',
        '    # between entries',
        '    ports: [80, 443]',
        '    total: compute(a, b)',
      ),
    ],
  ])('parses %s cleanly', (_name, text) => {
    expect(moduleProblems(text)).toEqual([]);
  });

  it("reads '- name:' over a block as a key, and '- Name:' as the value's type, by the name's case", () => {
    const keyed = initializerDump('const xs =', lines('  - nested:', '      a: 1', '    b: 2'));
    expect(keyed.startsWith(':')).toBe(true);
    expect(keyed).not.toContain('NamedType');
    expect(initializerDump('const xs =', lines('  - Point:', '      x: 1'))).toContain('NamedType');
  });
});

describe('one parse whatever the expected type (§1, note 11)', () => {
  it('parses a keyed block identically regardless of the expected type annotation', () => {
    const body = lines('  ...base', '  name: "api"', '  shorthand', '  nested:', '    count: 1');
    const untyped = initializerDump('const x =', body);
    expect(untyped.startsWith(':')).toBe(true);
    expect(initializerDump('const x: Service =', body)).toBe(untyped);
    expect(initializerDump('const x: Map<String, String> =', body)).toBe(untyped);
    expect(initializerDump('const x: { name: String, shorthand: Int } =', body)).toBe(untyped);
    expect(initializerDump('const x: Service | Map<String, String> =', body)).toBe(untyped);
  });

  it('parses an item block identically regardless of the expected type annotation', () => {
    const body = lines('  - 1', '  - -1', '  - ...rest', '  - key: "a"', '    count: 2');
    const untyped = initializerDump('const xs =', body);
    expect(untyped.startsWith(':')).toBe(true);
    expect(initializerDump('const xs: Array<Int> =', body)).toBe(untyped);
    expect(initializerDump('const xs: Json =', body)).toBe(untyped);
  });

  it('parses generated indented blocks identically under any expected type annotation', () => {
    const entryArb = fc.oneof(
      fc.constantFrom('a: 1', 'b: "x"', 'short', '...base'),
      fc.constant('nested:\n    inner: 1'),
    );
    fc.assert(
      fc.property(fc.array(entryArb, { minLength: 1, maxLength: 5 }), (entries) => {
        const body = entries.map((entry) => `  ${entry}`).join('\n');
        const plain = initializerDump('const x =', body);
        const typed = initializerDump('const x: Map<String, Any> =', body);
        expect(plain.startsWith(':')).toBe(true);
        expect(typed).toBe(plain);
      }),
      { numRuns: 50 },
    );
  });
});

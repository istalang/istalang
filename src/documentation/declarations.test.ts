/**
 * What a module offers its users, and how each kind of declaration reads; that every std module's is
 * whole is a sweep's to check (declarations.sweep.test.ts).
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { publicStdModules } from '../stdlib/stdlib-loader.ts';
import { describeModule } from './index.ts';

describe('the std', () => {
  it('has its public modules, the prelude included, and none internal', () => {
    expect(publicStdModules).toContain('/std/prelude');
    expect(publicStdModules).toContain('/std/time');
    expect(publicStdModules.filter((path) => path.includes('_'))).toEqual([]);
  });

  it('gives a type its functions, by its receiver, its owner or its operands', () => {
    const ofType = (path: string, type: string) =>
      describeModule(path)
        .declarations.filter(({ belongsTo }) => belongsTo === type)
        .map(({ name }) => name);
    expect(ofType('/std/prelude', 'Array')).toEqual(
      expect.arrayContaining(['push', 'map', 'op_index', 'Array.default']),
    );
    expect(ofType('/std/prelude', 'String')).toContain('includes');
    expect(ofType('/std/time', 'Duration')).toEqual(
      expect.arrayContaining(['Duration.parse', 'op_multiply', 'toString']),
    );
    // `2 * 1h` is a Duration's too, never listed under a type the module doesn't declare.
    expect(ofType('/std/time', 'Int')).toEqual([]);
    // `1 + "a"` is a String's, wherever it is described.
    expect(ofType('/std/strings', 'String').filter((name) => name === 'op_add').length).toBe(
      ofType('/std/prelude', 'String').filter((name) => name === 'op_add').length,
    );
    expect(ofType('/std/json', 'Json')).toContain('toJson');
    expect(ofType('/std/json', 'Optional')).toEqual(
      expect.arrayContaining(['toJson', 'Optional.fromJson']),
    );
  });

  it('says which public module owns each declaration, and which an operator calls', () => {
    const prelude = describeModule('/std/prelude').declarations;
    const named = (name: string) => prelude.filter((each) => each.name === name);
    // Declared in the prelude; declared in a public module it re-exports from; and declared in an
    // internal one, which no page shows, so the module offering it owns it.
    expect(named('push').map(({ owner }) => owner)).toContain('/std/prelude');
    const ofString = named('includes').filter(({ belongsTo }) => belongsTo === 'String');
    expect(ofString.map(({ owner }) => owner)).toEqual(ofString.map(() => '/std/strings'));
    expect(ofString.length).toBeGreaterThan(0);
    expect(named('try').map(({ declaredIn, owner }) => [declaredIn.includes('/_'), owner])).toEqual(
      named('try').map(() => [true, '/std/prelude']),
    );
    expect(named('op_index').every(({ isOperator }) => isOperator)).toBe(true);
    expect(prelude.filter(({ isOperator }) => isOperator).map(({ name }) => name)).not.toContain(
      'push',
    );
    expect(prelude.filter(({ kind, isOperator }) => kind !== 'function' && isOperator)).toEqual([]);
  });

  it("lists what the prelude takes from other modules, an internal one's too", () => {
    const names = describeModule('/std/prelude').declarations.map(({ name }) => name);
    expect(names).toEqual(expect.arrayContaining(['Int', 'String', 'try', 'catch', 'onExit']));
    expect(names).toEqual(expect.arrayContaining(['String.from', 'Int.parse', 'Float.parse']));
  });
});

const module = `# A banner, for maintainers.
"""
Prices orders.
"""

# What a customer pays for.
@Unknown
struct Order:
  # Shown on the invoice.
  id: String
  label: String = "_x"
  number: Int = _helper()
  _cache: Int = 0

enum State { Draft, _Hidden }

type Orders = Array<Order>

const limit = 5

# Its price.
fn total(self: Order, tax: Float = 0.2) -> Float:
  """Rounded down."""
  1.0

fn _helper(): 1

struct _Internal { a: Int }

fn read(self: _Internal) -> Int: self.a
`;

describe('a module of a package', () => {
  let directory = '';

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'ista-describe-'));
    writeFileSync(join(directory, 'orders.ista'), module);
  });

  afterAll(() => {
    rmSync(directory, { recursive: true });
  });

  it('reads as its users need it, without what is private or for the compiler', () => {
    const { doc, declarations } = describeModule('/pkg/orders', directory);
    expect(doc?.trim()).toBe('Prices orders.');
    const plain = {
      declaredIn: '/pkg/orders',
      owner: '/pkg/orders',
      isOperator: false,
      doc: undefined,
      summary: undefined,
      details: '',
      belongsTo: undefined,
      aliasFor: undefined,
    };
    expect(declarations).toEqual([
      {
        ...plain,
        kind: 'type',
        name: 'Order',
        head: 'struct Order:\n  # Shown on the invoice.\n  id: String\n  label: String = "_x"\n  number: Int = …\n  # … private',
        doc: 'What a customer pays for.',
        summary: 'What a customer pays for.',
      },
      { ...plain, kind: 'type', name: 'State', head: 'enum State:\n  Draft\n  # … private' },
      { ...plain, kind: 'type', name: 'Orders', head: 'type Orders = Array<Order>' },
      { ...plain, kind: 'constant', name: 'limit', head: 'const limit: 5' },
      {
        ...plain,
        kind: 'function',
        name: 'total',
        head: 'fn total(self: Order, tax: Float = …) -> Float',
        doc: 'Rounded down.',
        summary: 'Rounded down.',
        belongsTo: 'Order',
      },
    ]);
  });

  it("offers a type it re-exports with the type's static functions, and under its name there, and says whose they are", () => {
    const impl = 'struct Money { cents: Int }\n\nfn Money.zero() -> Money: Money{cents: 0}\n';
    writeFileSync(join(directory, '_impl.ista'), impl);
    writeFileSync(join(directory, 'money.ista'), "from '/pkg/_impl' export Money as Cash\n");
    const { declarations } = describeModule('/pkg/money', directory);
    expect(declarations.map(({ name, declaredIn }) => [name, declaredIn])).toEqual([
      ['Cash', '/pkg/_impl'],
      ['Cash.zero', '/pkg/_impl'],
    ]);
  });

  it('is refused by name when there is none', () => {
    expect(() => describeModule('/pkg/missing', directory)).toThrow("'/pkg/missing'");
    expect(() => describeModule('/std/missing')).toThrow("'/std/missing'");
  });
});

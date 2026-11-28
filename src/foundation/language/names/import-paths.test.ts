/**
 * The one path syntax (proposal 18): what reads as a path and its normal form, where a path
 * resolves from the module writing it, and the formatter's simplification, which keeps a path's
 * kind and the module it names.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  importPathOf,
  resolvedImportPath,
  simplifiedImportOf,
  spelledImportPath,
} from './import-paths.ts';

const invoice = '/pkg/billing/invoice';

describe('importPathOf', () => {
  it.each([
    ['/std/json', '/std/json'],
    ['/pkg/../std/json', '/std/json'],
    ['/pkg/./a/', '/pkg/a'],
    ['./a/../b', './b'],
    ['../x', '../x'],
    ['./../../x/y', '../../x/y'],
    ['./', './'],
    ['/', '/'],
    ['./main.test', './main.test'],
    ['./order.gen', './order.gen'],
  ])('reads %j in its normal form, %j', (text, normal) => {
    const path = importPathOf(text);
    expect(path && spelledImportPath(path)).toBe(normal);
  });

  it.each([
    ['json'],
    ['purchase/approve'],
    [''],
    ['/pkg/a//b'],
    ['//'],
    ['//pkg/a'],
    ['./a//'],
    ['/pkg/a:b'],
    ['/lib/a:/lib/b'],
    ['/pkg/.hidden'],
    ['/pkg/a.'],
    ['/..'],
    ['/std/../../x'],
    ['./a b'],
    ['./a\\b'],
    ['https://example.com/a'],
  ])('reads %j as no path', (text) => {
    expect(importPathOf(text)).toBeUndefined();
  });
});

describe('resolvedImportPath', () => {
  const resolved = (importer: string, text: string) => {
    const path = importPathOf(text);
    const target = path && resolvedImportPath(importer, path);
    return target && spelledImportPath(target);
  };

  it('resolves a relative path from the importer’s folder, within its package', () => {
    expect(resolved(invoice, './tax')).toBe('/pkg/billing/tax');
    expect(resolved(invoice, '../main')).toBe('/pkg/main');
    expect(resolved(invoice, '../../main')).toBeUndefined();
    expect(resolved('/std/runtime', './_endings')).toBe('/std/_endings');
    expect(resolved('/std/runtime', '../x')).toBeUndefined();
  });

  it('resolves `/pkg` to the importer’s own package, and any other root as written', () => {
    expect(resolved(invoice, '/pkg/billing/tax')).toBe('/pkg/billing/tax');
    expect(resolved('/std/runtime', '/pkg/json')).toBe('/std/json');
    expect(resolved(invoice, '/std/json')).toBe('/std/json');
    expect(resolved(invoice, '/lib/x/y')).toBe('/lib/x/y');
  });

  it('resolves nothing relative to a module no path names', () => {
    expect(resolved('untitled:Untitled-1', './a')).toBeUndefined();
    expect(resolved('untitled:Untitled-1', '/pkg/a')).toBe('/pkg/a');
  });
});

describe('simplifiedImportOf', () => {
  it.each([
    ['../billing/tax', './tax'],
    ['./../billing/tax', './tax'],
    ['/pkg/../std/json', '/std/json'],
    ['/pkg/billing/tax', '/pkg/billing/tax'],
    ['../main/', '../main'],
    ['./reports/../tax', './tax'],
    ['../../outside', '../../outside'],
    ['json', 'json'],
    ['../', '../'],
    ['./../', '../'],
  ])('writes %j as %j in the invoice module', (text, simplified) => {
    expect(simplifiedImportOf(invoice, text)).toBe(simplified);
  });

  it('keeps a path to a folder, the package itself included, in its normal form', () => {
    expect(simplifiedImportOf('/pkg/main', './')).toBe('./');
    expect(simplifiedImportOf('/pkg/a/b', '../')).toBe('../');
    expect(simplifiedImportOf('/pkg/a/b', './../')).toBe('../');
  });

  it('simplifies by the normal form alone where the importer is unknown', () => {
    expect(simplifiedImportOf(undefined, './a/../b')).toBe('./b');
    expect(simplifiedImportOf(undefined, '../billing/tax')).toBe('../billing/tax');
  });

  const segment = fc.constantFrom('a', 'b', 'billing', 'tax', 'x.test');
  const part = fc.oneof(segment, fc.constantFrom('.', '..'));
  const importer = fc
    .array(segment, { minLength: 1, maxLength: 4 })
    .map((segments) => `/pkg/${segments.join('/')}`);
  const path = fc
    .tuple(
      fc.constantFrom('./', '../', '/pkg/', '/std/'),
      fc.array(part, { maxLength: 5 }),
      segment,
    )
    .map(([start, parts, last]) => `${start}${[...parts, last].join('/')}`);

  it('is idempotent, keeps the kind and names the same module', () => {
    fc.assert(
      fc.property(importer, path, (module, written) => {
        const once = simplifiedImportOf(module, written);
        expect(simplifiedImportOf(module, once)).toBe(once);
        expect(once.startsWith('/')).toBe(written.startsWith('/'));
        const [before, after] = [written, once].map((each) => {
          const read = importPathOf(each);
          const target = read && resolvedImportPath(module, read);
          return target && spelledImportPath(target);
        });
        expect(after).toBe(before);
      }),
    );
  });
});

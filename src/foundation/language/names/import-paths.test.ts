/**
 * The one path syntax (proposal 18): what reads as a path and its normal form, where a path
 * resolves from the module writing it, and the formatter's simplification, which keeps a path's
 * kind and the module it names.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  importPathOf,
  modulePlaceOf,
  type ResolvedImport,
  resolvedImportPath,
  simplifiedImportOf,
  spelledImportPath,
  spelledModulePlace,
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

/** A resolved import as one text: a place's canonical path, or the mount it goes through. */
function spelledResolved(target: ResolvedImport): string {
  return target.kind === 'place'
    ? spelledModulePlace(target)
    : `${target.from} through ${spelledModulePlace({ copy: target.mount, path: target.path })}`;
}

function resolvedText(importer: string, text: string): string | undefined {
  const path = importPathOf(text);
  const target = path && resolvedImportPath(importer, path);
  return target && spelledResolved(target);
}

describe('modulePlaceOf', () => {
  it.each([
    ['/std/time', '/std', ['time']],
    ['/pkg/billing/invoice', '/pkg', ['billing', 'invoice']],
    ['/pkg', '/pkg', []],
    ['/lib/forms/form', '/lib/forms', ['form']],
    ['/lib/http-router/lib/forms/form', '/lib/http-router', ['lib', 'forms', 'form']],
    ['/lib/http-router:/lib/forms/form', '/lib/http-router:/lib/forms', ['form']],
    ['/a/b:/c/d:/e/f/g', '/a/b:/c/d:/e/f', ['g']],
  ])('reads %j as the place %j, %j', (text, copy, path) => {
    expect(modulePlaceOf(text)).toEqual({ copy, path });
  });

  it.each([
    ['untitled:Untitled-1'],
    ['/lib'],
    ['/pkg/a/'],
    ['/pkg/../x'],
    ['/ista/x/y'],
    ['/pkg:/lib/a/b'],
    ['/lib/a:/std/b'],
    ['/lib/a/b:/lib/c/d'],
    ['/lib/a:'],
    ['pkg/a'],
  ])('reads %j as no place', (text) => {
    expect(modulePlaceOf(text)).toBeUndefined();
  });
});

describe('resolvedImportPath', () => {
  const resolved = resolvedText;

  it('resolves a relative path from the importer’s folder, within its package', () => {
    expect(resolved(invoice, './tax')).toBe('/pkg/billing/tax');
    expect(resolved(invoice, '../main')).toBe('/pkg/main');
    expect(resolved(invoice, '../../main')).toBeUndefined();
    expect(resolved('/std/runtime', './_endings')).toBe('/std/_endings');
    expect(resolved('/std/runtime', '../x')).toBeUndefined();
  });

  it('resolves `/pkg` to the importer’s own package, and any other root through its mounts', () => {
    expect(resolved(invoice, '/pkg/billing/tax')).toBe('/pkg/billing/tax');
    expect(resolved('/std/runtime', '/pkg/json')).toBe('/std/json');
    expect(resolved(invoice, '/std/json')).toBe('/std/json');
    expect(resolved(invoice, '/lib/x/y')).toBe('/pkg through /lib/x/y');
    expect(resolved('/lib/d/a/b', '/lib/x/y')).toBe('/lib/d through /lib/x/y');
    expect(resolved('/lib/d:/lib/e/a', '/pkg/b')).toBe('/lib/d:/lib/e/b');
    expect(resolved('/lib/d:/lib/e/a/b', '../c')).toBe('/lib/d:/lib/e/c');
    expect(resolved(invoice, '/ista/x/y')).toBeUndefined();
    expect(resolved(invoice, '/lib')).toBeUndefined();
  });

  it('resolves inside a mounted package by that package’s own namespace', () => {
    expect(resolved('/lib/d/x', '/pkg/../lib/y/z')).toBe('/lib/d through /lib/y/z');
    expect(resolved('/lib/d/x', '../y')).toBeUndefined();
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
        const [before, after] = [written, once].map((each) => resolvedText(module, each));
        expect(after).toBe(before);
      }),
    );
  });
});

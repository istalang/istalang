/**
 * The import block (imports.ts): every import hoisted, one statement per path, sorted by path, its
 * items `*`, each `* as m`, then the names filling lines; checked on examples and over generated
 * modules, which keep what they bind and format once and for all.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseText } from '../compiler/parser/parse.test-kit.ts';
import { lines, roundTripOf } from './format.test-kit.ts';
import { formatCheckedModule, formatText } from './format.ts';

describe('the import block', () => {
  it('hoists the imports, sorted by path: root ones, then ../ from the farthest, then ./', () => {
    const text = lines(
      "from './b' import a",
      'fn f(): 1',
      "from './a' import a",
      "from '../near' import x",
      "from '../../far' import y",
      "from '/pkg/zeta' import z",
      "from '/pkg/Time' import t",
    );
    expect(formatText(text)).toBe(
      lines(
        "from '/pkg/Time' import t",
        "from '/pkg/zeta' import z",
        "from '../../far' import y",
        "from '../near' import x",
        "from './a' import a",
        "from './b' import a",
        '',
        'fn f(): 1',
      ),
    );
  });

  it('simplifies each path, keeping it relative or absolute, then merges and sorts by it', () => {
    const text = lines(
      'from "../billing/tax" import a',
      "from './tax' import b",
      "from '/pkg/billing/tax' import c",
      "from '/pkg/../std/json' import j",
      "from './../main/' import m",
    );
    const module = '/pkg/billing/invoice';
    expect(formatCheckedModule(parseText(text), () => ({ anyGroupings: new Map(), module }))).toBe(
      lines(
        "from '/pkg/billing/tax' import c",
        "from '/std/json' import j",
        "from '../main' import m",
        'from "./tax" import a, b',
      ),
    );
  });

  it('merges the imports of a path: *, each * as m by m, then the names, on one line when they fit', () => {
    const text = lines(
      "from '/std/json' import encode, Decoder as D",
      "from '/std/json' import * as j",
      "from '/std/json' import *",
      "from '/std/json' import * as a",
    );
    expect(formatText(text)).toBe(lines("from '/std/json' import *, * as a, * as j, Decoder as D"));
  });

  it('drops a name a * of its path binds too, keeping renamed, private and commented ones', () => {
    const merged = lines(
      "from '/pkg/lib' import (*, a, b as c, _d, a as a)",
      "from '/pkg/lib' import e",
    );
    expect(formatText(merged)).toBe(lines("from '/pkg/lib' import *, _d, b as c"));
    const commented = lines("from '/pkg/lib' import (", '  *', '  a # about a', '  b', ')');
    expect(formatText(commented)).toBe(commented.replace('  b\n', ''));
    // A statement's comment may be about its names, unless it holds the `*` too.
    const statementComments = lines(
      "from '/pkg/lib' import e # about e",
      "from '/pkg/lib' import (*, f) # about the star",
    );
    expect(formatText(statementComments)).toBe(
      lines("from '/pkg/lib' import (", '  * # about the star', '  e # about e', ')'),
    );
  });

  it('puts each star on a line of its own once the import breaks, the names filling the lines after', () => {
    const [first, second] = ['firstNamespaceAlias', 'secondNamespaceAlias'];
    const text = lines(
      `from '/pkg/module/path' import (*, * as ${second}, * as ${first}, decodeAll as d, encodeAll as e)`,
    );
    expect(formatText(text)).toBe(
      lines(
        "from '/pkg/module/path' import (",
        '  *',
        `  * as ${first}`,
        `  * as ${second}`,
        '  decodeAll as d, encodeAll as e',
        ')',
      ),
    );
  });

  it('keeps one star alone on one line, and names bare while they fit', () => {
    const text = lines(
      "from '/std/json' import * as json",
      "from '/std/time' import *",
      "from '/pkg/x' import b, a",
    );
    expect(formatText(text)).toBe(
      lines(
        "from '/std/time' import *",
        "from '/std/json' import * as json",
        "from '/pkg/x' import a, b",
      ),
    );
  });

  it('puts statements on one line before broken ones among paths of one kind, stars or not', () => {
    const names = ['firstExportedName', 'secondExportedName', 'thirdExportedName', 'thirdOfThem'];
    const text = lines(
      `from '/pkg/a' import ${names.join(', ')}, fifthExportedName`,
      "from '/pkg/b' import *",
      "from '/pkg/c' import c",
    );
    expect(formatText(text)).toBe(
      lines(
        "from '/pkg/b' import *",
        "from '/pkg/c' import c",
        "from '/pkg/a' import (",
        `  fifthExportedName, ${names.slice(0, 2).join(', ')}`,
        `  ${names.slice(2).join(', ')}`,
        ')',
      ),
    );
  });

  it('puts statements with *, then with * as m, first among paths of one kind', () => {
    const text = lines(
      "from './a' import a",
      "from './m' import * as m",
      "from './z' import *",
      "from '/pkg/b' import b",
      "from '/pkg/c' import * as c",
      "from '/pkg/d' import (*, d as dee)",
      "from '../e' import e",
      "from '../f' import * as f",
    );
    expect(formatText(text)).toBe(
      lines(
        "from '/pkg/d' import *, d as dee",
        "from '/pkg/c' import * as c",
        "from '/pkg/b' import b",
        "from '../f' import * as f",
        "from '../e' import e",
        "from './z' import *",
        "from './m' import * as m",
        "from './a' import a",
      ),
    );
  });

  it('packs names past the width into lines within 66 columns, alphabetically regardless of case', () => {
    const names = Array.from({ length: 14 }, (_, index) => `name${String(index).padStart(2, '0')}`);
    const formatted =
      formatText(lines(`from '/pkg/module/path' import Zed, ${names.join(', ')}`)) ?? '';
    expect(formatted.split('\n')).toEqual([
      "from '/pkg/module/path' import (",
      `  ${names.slice(0, 8).join(', ')}`,
      `  ${names.slice(8).join(', ')}, Zed`,
      ')',
      '',
    ]);
  });

  it('keeps each comment by its import or name, and a module header at the top', () => {
    const text = lines(
      '# header',
      '',
      "from './x' import b  # why b",
      '# about a',
      "from '/pkg/lib' import a",
      "from './x' import c  # why c",
      "from '/pkg/lib' import (",
      '  e  # why e',
      '  d',
      ')',
    );
    const { actual, expected, formatted } = roundTripOf(text);
    expect(actual).toEqual(expected);
    expect(formatted).toBe(
      lines(
        '# header',
        '',
        "from '/pkg/lib' import (",
        '  # about a',
        '  a',
        '  d',
        '  e # why e',
        ')',
        "from './x' import (",
        '  b # why b',
        '  c # why c',
        ')',
      ),
    );
  });

  it('keeps a header lying against a declaration at the top, above the imports hoisted', () => {
    const text = lines(
      '# outcome: 1',
      '# what it shows',
      'fn f(): 1',
      "from '/pkg/m' import * as m",
    );
    expect(formatText(text)).toBe(
      lines('# outcome: 1', '# what it shows', "from '/pkg/m' import * as m", '', 'fn f(): 1'),
    );
  });

  it('leaves an annotated import alone, its annotation on it only', () => {
    const plain = lines('@foo', "from '/pkg/x' import a", "from '/pkg/x' import b");
    // The annotated import takes two lines, so it sorts after the one on one line.
    expect(formatText(plain)).toBe(
      lines("from '/pkg/x' import b", '@foo', "from '/pkg/x' import a"),
    );
    const commented = lines('@foo', "from '/pkg/x' import a", "from '/pkg/x' import b # bee");
    const { actual, expected, formatted } = roundTripOf(commented);
    expect(actual).toEqual(expected);
    expect(formatted).toContain("@foo\nfrom '/pkg/x' import a");
  });

  const paths = ['lib', 'a/b', '../up', '../../far', './near', './Near'];
  const items = ['*', '* as ns', '* as other', 'one', 'two as deux', 'Three', 'four', '_five'];
  const comment = (text: string) => fc.constantFrom('', text);
  const statement = fc
    .record({
      path: fc.constantFrom(...paths),
      items: fc.uniqueArray(fc.constantFrom(...items), { minLength: 1, maxLength: 4 }),
      parenthesized: fc.boolean(),
      leading: comment('# leading\n'),
      annotation: fc.constantFrom('', '@foo\n'),
      opening: comment(' # opening'),
      first: comment(' # first'),
      trailing: comment('  # trailing'),
    })
    .map(
      ({
        path,
        items: [head, ...tail],
        parenthesized,
        leading,
        annotation,
        opening,
        first,
        trailing,
      }) =>
        parenthesized
          ? `${leading}${annotation}from '${path}' import (${opening}\n  ${[`${head}${first}`, ...tail].join('\n  ')}\n)${trailing}`
          : `${leading}${annotation}from '${path}' import ${[head, ...tail].join(', ')}${trailing}`,
    );

  it('keeps what generated imports bind, their comments and annotations, one statement per path but for annotated ones, formatting once and for all', () => {
    fc.assert(
      fc.property(fc.array(statement, { minLength: 1, maxLength: 8 }), (statements) => {
        const text = lines(...statements, 'fn f(): 1');
        const { actual, expected, reparsed } = roundTripOf(text);
        expect(actual).toEqual(expected);
        // An annotated import stands alone; every other path has one statement.
        const written = reparsed.root.items.flatMap((item) =>
          item.kind === 'ImportDeclaration' && (item.annotations ?? []).length === 0
            ? [item.path.value]
            : [],
        );
        expect(written).toEqual([...new Set(written)]);
        expect(parseText(statements.join('\n')).diagnostics).toEqual([]);
      }),
      { numRuns: 200 },
    );
  });
});

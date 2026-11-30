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
      "import a from './b'",
      'fn f(): 1',
      "import a from './a'",
      "import x from '../near'",
      "import y from '../../far'",
      "import z from '/pkg/zeta'",
      "import t from '/pkg/Time'",
    );
    expect(formatText(text)).toBe(
      lines(
        "import t from '/pkg/Time'",
        "import z from '/pkg/zeta'",
        "import y from '../../far'",
        "import x from '../near'",
        "import a from './a'",
        "import a from './b'",
        '',
        'fn f(): 1',
      ),
    );
  });

  it('simplifies each path, keeping it relative or absolute, then merges and sorts by it', () => {
    const text = lines(
      'import a from "../billing/tax"',
      "import b from './tax'",
      "import c from '/pkg/billing/tax'",
      "import j from '/pkg/../std/json'",
      "import m from './../main/'",
    );
    const module = '/pkg/billing/invoice';
    expect(formatCheckedModule(parseText(text), () => ({ anyGroupings: new Map(), module }))).toBe(
      lines(
        "import c from '/pkg/billing/tax'",
        "import j from '/std/json'",
        "import m from '../main'",
        'import a, b from "./tax"',
      ),
    );
  });

  it('merges the imports of a path: *, each * as m by m, then the names, on one line when they fit', () => {
    const text = lines(
      "import encode, Decoder as D from '/std/json'",
      "import * as j from '/std/json'",
      "import * from '/std/json'",
      "import * as a from '/std/json'",
    );
    expect(formatText(text)).toBe(lines("import *, * as a, * as j, Decoder as D from '/std/json'"));
  });

  it('drops a name a * of its path binds too, keeping renamed, private and commented ones', () => {
    const merged = lines(
      "import (*, a, b as c, _d, a as a) from '/pkg/lib'",
      "import e from '/pkg/lib'",
    );
    expect(formatText(merged)).toBe(lines("import *, _d, b as c from '/pkg/lib'"));
    const commented = lines('import (', '  *', '  a # about a', '  b', ") from '/pkg/lib'");
    expect(formatText(commented)).toBe(commented.replace('  b\n', ''));
    // A statement's comment may be about its names, unless it holds the `*` too.
    const statementComments = lines(
      "import e from '/pkg/lib' # about e",
      "import (*, f) from '/pkg/lib' # about the star",
    );
    expect(formatText(statementComments)).toBe(
      lines('import (', '  * # about the star', '  e # about e', ") from '/pkg/lib'"),
    );
  });

  it('puts each star on a line of its own once the import breaks, the names filling the lines after', () => {
    const [first, second] = ['firstNamespaceAlias', 'secondNamespaceAlias'];
    const text = lines(
      `import (*, * as ${second}, * as ${first}, decodeAll as d, encodeAll as e) from '/pkg/module/path'`,
    );
    expect(formatText(text)).toBe(
      lines(
        'import (',
        '  *',
        `  * as ${first}`,
        `  * as ${second}`,
        '  decodeAll as d, encodeAll as e',
        ") from '/pkg/module/path'",
      ),
    );
  });

  it('keeps one star alone on one line, and names bare while they fit', () => {
    const text = lines(
      "import * as json from '/std/json'",
      "import * from '/std/time'",
      "import b, a from '/pkg/x'",
    );
    expect(formatText(text)).toBe(
      lines(
        "import * from '/std/time'",
        "import * as json from '/std/json'",
        "import a, b from '/pkg/x'",
      ),
    );
  });

  it('puts statements on one line before broken ones among paths of one kind, stars or not', () => {
    const names = ['firstExportedName', 'secondExportedName', 'thirdExportedName', 'thirdOfThem'];
    const text = lines(
      `import ${names.join(', ')}, fifthExportedName from '/pkg/a'`,
      "import * from '/pkg/b'",
      "import c from '/pkg/c'",
    );
    expect(formatText(text)).toBe(
      lines(
        "import * from '/pkg/b'",
        "import c from '/pkg/c'",
        'import (',
        `  fifthExportedName, ${names.slice(0, 2).join(', ')}`,
        `  ${names.slice(2).join(', ')}`,
        ") from '/pkg/a'",
      ),
    );
  });

  it('puts statements with *, then with * as m, first among paths of one kind', () => {
    const text = lines(
      "import a from './a'",
      "import * as m from './m'",
      "import * from './z'",
      "import b from '/pkg/b'",
      "import * as c from '/pkg/c'",
      "import (*, d as dee) from '/pkg/d'",
      "import e from '../e'",
      "import * as f from '../f'",
    );
    expect(formatText(text)).toBe(
      lines(
        "import *, d as dee from '/pkg/d'",
        "import * as c from '/pkg/c'",
        "import b from '/pkg/b'",
        "import * as f from '../f'",
        "import e from '../e'",
        "import * from './z'",
        "import * as m from './m'",
        "import a from './a'",
      ),
    );
  });

  it('packs names past the width into lines within 66 columns, alphabetically regardless of case', () => {
    const names = Array.from({ length: 14 }, (_, index) => `name${String(index).padStart(2, '0')}`);
    const formatted =
      formatText(lines(`import Zed, ${names.join(', ')} from '/pkg/module/path'`)) ?? '';
    expect(formatted.split('\n')).toEqual([
      'import (',
      `  ${names.slice(0, 8).join(', ')}`,
      `  ${names.slice(8).join(', ')}, Zed`,
      ") from '/pkg/module/path'",
      '',
    ]);
  });

  it('keeps each comment by its import or name, and a module header at the top', () => {
    const text = lines(
      '# header',
      '',
      "import b from './x'  # why b",
      '# about a',
      "import a from '/pkg/lib'",
      "import c from './x'  # why c",
      'import (',
      '  e  # why e',
      '  d',
      ") from '/pkg/lib'",
    );
    const { actual, expected, formatted } = roundTripOf(text);
    expect(actual).toEqual(expected);
    expect(formatted).toBe(
      lines(
        '# header',
        '',
        'import (',
        '  # about a',
        '  a',
        '  d',
        '  e # why e',
        ") from '/pkg/lib'",
        'import (',
        '  b # why b',
        '  c # why c',
        ") from './x'",
      ),
    );
  });

  it('keeps a header lying against a declaration at the top, above the imports hoisted', () => {
    const text = lines(
      '# outcome: 1',
      '# what it shows',
      'fn f(): 1',
      "import * as m from '/pkg/m'",
    );
    expect(formatText(text)).toBe(
      lines('# outcome: 1', '# what it shows', "import * as m from '/pkg/m'", '', 'fn f(): 1'),
    );
  });

  it('leaves an annotated import alone, its annotation on it only', () => {
    const plain = lines('@foo', "import a from '/pkg/x'", "import b from '/pkg/x'");
    // The annotated import takes two lines, so it sorts after the one on one line.
    expect(formatText(plain)).toBe(
      lines("import b from '/pkg/x'", '@foo', "import a from '/pkg/x'"),
    );
    const commented = lines('@foo', "import a from '/pkg/x'", "import b from '/pkg/x' # bee");
    const { actual, expected, formatted } = roundTripOf(commented);
    expect(actual).toEqual(expected);
    expect(formatted).toContain('@foo\nimport a from');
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
          ? `${leading}${annotation}import (${opening}\n  ${[`${head}${first}`, ...tail].join('\n  ')}\n) from '${path}'${trailing}`
          : `${leading}${annotation}import ${[head, ...tail].join(', ')} from '${path}'${trailing}`,
    );

  it('keeps what generated imports bind, their comments and annotations, one statement per path but for annotated ones, formatting once and for all', () => {
    fc.assert(
      fc.property(fc.array(statement, { minLength: 1, maxLength: 8 }), (statements) => {
        const text = lines(...statements, 'fn f(): 1');
        const { actual, expected, reparsed } = roundTripOf(text);
        expect(actual).toEqual(expected);
        // An annotated import stands alone; every other path has one statement.
        const written = reparsed.root.items.flatMap((item) =>
          item.kind === 'ImportDeclaration' &&
          item.path.kind === 'StringLiteral' &&
          (item.annotations ?? []).length === 0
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

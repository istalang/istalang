/**
 * The rows of the 'What changes in behaviour' table of docs/proposals/5-indented-values.md that
 * read the toolchain's own output: `Json?` is `Json` as a type, `[g` over `(1)]` parses as two
 * items, and the formatter breaks a long list and a long import. The rows a program states are
 * conformance tests, under the spec section of each (test/conformance/).
 */

import { describe, expect, it } from 'vitest';
import { formatText } from '../formatter/format.ts';
import { stdProgramOf } from './binder/bind.test-kit.ts';
import { sameNormalForm } from './checker/types/identity/identity.ts';
import type { Type } from './checker/types/type/index.ts';
import { checkProgram } from './checker/wiring/program/program-checking.ts';
import { dumpClean, lines } from './parser/parse.test-kit.ts';
import { programModule } from './program/modules.ts';
import { idOf } from './program/program.test-kit.ts';
import type { FunctionDeclaration } from './syntax/declarations/functions.ts';

/** The parameter types of the first function `source` declares, as checked. */
function parameterTypesOf(source: string): { readonly types: readonly Type[] } {
  const program = stdProgramOf({ 'main.ista': source });
  const checker = checkProgram(program);
  const fn = programModule(program, idOf('main.ista')).tree.root.items.find(
    (item): item is FunctionDeclaration => item.kind === 'FunctionDeclaration',
  );
  return { types: fn === undefined ? [] : checker.parametersOf(fn).map(({ type }) => type) };
}

describe('proposal 5 behaviour table: row by row', () => {
  it('row 12: "Json?" is "Json"', () => {
    const { types } = parameterTypesOf(
      "from '/std/json' import Json\nfn check(a: Json, b: Json?): ()",
    );
    const [plain, optional] = types;
    expect(plain !== undefined && optional !== undefined && sameNormalForm(plain, optional)).toBe(
      true,
    );
  });

  it('row 23: "[g" with "(1)]" on the next line parses as two items, g and (1)', () => {
    expect(dumpClean('expression', lines('[g', '  (1)]'))).toBe(
      dumpClean('expression', '[g, (1)]'),
    );
  });

  it('row 26: "ista fmt" on a list too long for its line prints one item per line with no ","', () => {
    const long =
      'const names = ["first-very-long-item-name", "second-very-long-item-name", "third-very-long-item-name", "fourth-very-long-item-name"]\n';
    expect(formatText(long)).toBe(
      lines(
        'const names = [',
        '  "first-very-long-item-name"',
        '  "second-very-long-item-name"',
        '  "third-very-long-item-name"',
        '  "fourth-very-long-item-name"',
        ']',
        '',
      ),
    );
  });

  it('row 30: "ista fmt" on a bare import too long for its line formats it parenthesized, its names filling lines', () => {
    const longBare =
      "from '/pkg/purchase/approval/workflow' import approvePurchaseRequest, rejectPurchaseRequest, cancelPurchaseRequest, notifyPurchaseReviewers, ChargeVerdict\n";
    expect(formatText(longBare)).toBe(
      lines(
        "from '/pkg/purchase/approval/workflow' import (",
        '  approvePurchaseRequest, cancelPurchaseRequest, ChargeVerdict',
        '  notifyPurchaseReviewers, rejectPurchaseRequest',
        ')',
        '',
      ),
    );
  });
});

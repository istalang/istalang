/**
 * Parenthesized import lists and import renames (proposal 5 §7, note 11): 'import (a, b, c as see)
 * from "./lib"' parses to the tree its one-line form does, following §6's line-break rule, and
 * formatter round-trips (bare on one line while the names fit, else in parentheses filling lines).
 * Which forms are refused and what each binds is conformance's
 * (test/conformance/13-modules-and-packages/01-modules/).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatText } from '../../../../formatter/format.ts';
import { dumpClean, lines } from '../../parse.test-kit.ts';

describe('parenthesized import lists (§13.1, §6, §7)', () => {
  it.each([
    [
      'parenthesized names separated by line breaks without commas',
      lines('import (', '  approve', '  Verdict', '  chargeCard', ") from '/pkg/purchase/approve'"),
      "import (approve, Verdict, chargeCard) from '/pkg/purchase/approve'",
    ],
    [
      'parenthesized names with trailing commas, mixed commas and line breaks, comments and blank lines',
      lines(
        'import (',
        '  # first group',
        '  approve, Verdict',
        '',
        '  # second group',
        '  chargeCard,',
        ") from '/pkg/purchase/approve'",
      ),
      "import (approve, Verdict, chargeCard) from '/pkg/purchase/approve'",
    ],
    [
      'single parenthesized name across lines',
      lines('import (', '  approve', ") from '/pkg/purchase/approve'"),
      "import (approve) from '/pkg/purchase/approve'",
    ],
  ])('parses %s to the same tree as on one line', (_name, multiLine, oneLine) => {
    const dumpMulti = dumpClean('module', multiLine);
    expect(dumpMulti.startsWith('NOT CLEAN:')).toBe(false);
    expect(dumpMulti).toBe(dumpClean('module', oneLine));
  });

  it('gives the same tree when any comma in a generated parenthesized import is replaced with a line break', () => {
    const namesArb = fc.uniqueArray(
      fc.constantFrom('alpha', 'beta', 'gamma', 'delta', 'epsilon', 'Verdict', 'Config'),
      { minLength: 2, maxLength: 6 },
    );
    fc.assert(
      fc.property(
        namesArb,
        fc.array(fc.constantFrom(', ', '\n  ', ',\n  ', '\n  # comment\n  '), {
          minLength: 5,
          maxLength: 5,
        }),
        (names, joins) => {
          const oneLine = `import (${names.join(', ')}) from '/pkg/pkg/mod'`;
          const broken = `import (\n  ${names
            .map((name, index) =>
              index === 0 ? name : `${joins[(index - 1) % joins.length]}${name}`,
            )
            .join('')}\n) from '/pkg/pkg/mod'`;
          expect(dumpClean('module', broken)).toBe(dumpClean('module', oneLine));
        },
      ),
      { numRuns: 50 },
    );
  });
});

describe('formatting parenthesized and bare imports (§7)', () => {
  it('prints short imports bare on one line, and breaks a long one into parentheses filling lines', () => {
    const shortBare = "import approve, Verdict from '/pkg/purchase/approve'\n";
    expect(formatText(shortBare)).toBe(shortBare);
    expect(formatText("import (approve, Verdict) from '/pkg/purchase/approve'\n")).toBe(shortBare);

    const longBare =
      "import approvePurchaseRequest, rejectPurchaseRequest, cancelPurchaseRequest, notifyPurchaseReviewers, ChargeVerdict from '/pkg/purchase/approval/workflow'\n";
    const formatted = formatText(longBare) ?? '';
    expect(formatted).toBe(
      lines(
        'import (',
        '  approvePurchaseRequest, cancelPurchaseRequest, ChargeVerdict',
        '  notifyPurchaseReviewers, rejectPurchaseRequest',
        ") from '/pkg/purchase/approval/workflow'",
        '',
      ),
    );
    expect(formatText(formatted)).toBe(formatted);
  });
});

describe('import renames ("c as see") in bare and parenthesized imports (§7)', () => {
  it.each([
    ['bare one-line import with "as" rename', "import a, b, c as see from './lib'"],
    ['parenthesized one-line import with "as" rename', "import (a, b, c as see) from './lib'"],
    [
      'parenthesized multi-line import with "as" rename and no commas',
      lines('import (', '  a', '  b', '  c as see', ") from './lib'"),
    ],
    [
      'parenthesized multi-line import where "as see" continues the item across a line break (§6)',
      lines('import (', '  a', '  b', '  c', '    as see', ") from './lib'"),
    ],
  ])('parses %s without diagnostics and formats it bare on one line', (_name, text) => {
    expect(dumpClean('module', text).startsWith('NOT CLEAN:')).toBe(false);
    expect(formatText(text)).toBe("import a, b, c as see from './lib'\n");
  });
});

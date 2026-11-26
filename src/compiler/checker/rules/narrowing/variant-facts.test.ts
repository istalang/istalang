/**
 * Variant facts (proposal 19, Rule 3): a value of an enum its tests proved holds one variant reads
 * that variant's fields, read-only; and the variants its tests left decide as a type would, so a
 * `match` needs no case for another, a case for one is reached by no value (5422), and a test
 * taking every one left is always true (5421), of an enum alone or of a union holding it, whatever
 * order its tests ran in. A variant a guard or a test of its fields may have left stays possible,
 * a value of a union reads no variant's field, and a callee that may change the value forgets.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { checkedApart, reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { answered, checkedRevision, everyModule } from '../../revisions.test-kit.ts';
import {
  codes,
  decidedCondition,
  gives,
  givesImporting,
  heldNoValue,
} from './narrowing.test-kit.ts';

const {
  unknownField: { code: unknownField },
  nonExhaustiveMatch: { code: nonExhaustive },
  readOnlyPart: { code: readOnlyPart },
  fieldOrMethod: { code: fieldOrMethod },
  privateField: { code: privateField },
} = checkerDiagnostics;

const decision = [
  'enum Decision:',
  '  Approved',
  '  Rejected(by: String, reason: String)',
  '  Pending(since: Int, note: Int?)',
  'struct Case:',
  '  d: Decision',
  '',
].join('\n');

/** The codes `body`, the lines of a function taking `parameter` and giving a `String`, reports. */
const reportedIn = (parameter: string, ...body: readonly string[]) =>
  codes(
    `${decision}fn take(x: &Decision): x = Approved\nfn reset(self: &Decision): self = Approved\nfn f(${parameter}) -> String:\n${body.map((line) => `  ${line}`).join('\n')}\n`,
  );

/** The codes `body`, the lines of a function taking `d: Decision` and giving a `String`, reports. */
const reportedBy = (...body: readonly string[]) => reportedIn('d: Decision', ...body);

describe('a value proved to hold one variant reads its fields', () => {
  it.each([
    ['where an is holds', 'if d is Rejected(...): d.by', 'else: "-"'],
    ['in a case on it', 'match d:', '  case Rejected(...): d.by', '  case _: "-"'],
    ['through its as name', 'match d:', '  case Rejected(...) as r: r.by', '  case _: "-"'],
    ['through an is’s as name', 'if d is Rejected(...) as r: r.by', 'else: "-"'],
    ['with a field tested', 'if d is Rejected(by: "ann", ...): d.reason', 'else: "-"'],
    ['where one variant is left', 'if d is Approved or d is Pending(...): return "-"', 'd.by'],
    [
      'after a case leaves one',
      'match d:',
      '  case Approved: "-"',
      '  case Pending(...): "-"',
      '  case _: d.by',
    ],
    ['through a stable path', 'const c = Case{d}', 'if c.d is Rejected(...): c.d.by', 'else: "-"'],
    [
      'of a union’s enum member',
      'const u: Decision | Int = d',
      'if u is Rejected(...): u.by',
      'else: "-"',
    ],
  ])('%s', (_, ...body) => {
    expect(reportedBy(...body)).toEqual([]);
  });

  it('reads them as the program runs, of a generic enum’s instance too', async () => {
    const declarations = [
      decision,
      'fn byOf(d: Decision) -> String:',
      '  if d is Rejected(...) as r: `${r.by}:${d.reason}`',
      '  elif d is Pending(...): `${d.since}`',
      '  else: "-"',
      'fn valueOf<T>(r: Result<T, String>, other: T) -> T:',
      '  if r is Ok(...): r.value',
      '  else: other',
    ].join('\n');
    const body =
      '`${byOf(Rejected(by: "ann", reason: "no"))} ${byOf(Pending(since: 3, note: none))} ${byOf(Approved)} ${valueOf(Ok(5), 0)} ${valueOf(Err("e"), 7)}`';
    expect(await gives(body, declarations)).toBe('ann:no 3 - 5 7');
  });

  it('calls a function a variant’s field holds', async () => {
    const declarations = [
      'enum Callback:',
      '  Idle',
      '  Armed(run: fn() -> String)',
      'fn fire(c: Callback) -> String:',
      '  if c is Armed(...): c.run()',
      '  else: "-"',
    ].join('\n');
    expect(await gives('`${fire(Armed(run: fn(): "ran"))} ${fire(Idle)}`', declarations)).toBe(
      'ran -',
    );
  });

  it('narrows a variant’s field as a stored field', async () => {
    const declarations = [
      decision,
      'fn noted(d: Decision) -> Int:',
      '  if d is Pending(...) and d.note != none: d.note + 1',
      '  else: 0',
    ].join('\n');
    expect(await gives('`${noted(Pending(since: 1, note: 4))}`', declarations)).toBe('5');
  });
});

describe('a name a pattern binds learns the variant it proves of its part', () => {
  it.each([
    ['in a case on a payload', 'match o:', '  case Ok(Rejected(...) as r): r.by', '  case _: "-"'],
    ['in an is on a payload', 'if o is Ok(Rejected(...) as r): r.by', 'else: "-"'],
    [
      'in a payload’s named field',
      'match o:',
      '  case Ok(value: Rejected(...) as r): r.by',
      '  case _: "-"',
    ],
  ])('%s', (_, ...body) => {
    expect(reportedIn('o: Result<Decision, String>', ...body)).toEqual([]);
  });

  it('and, binding the whole subject, what the cases before it left', () => {
    const left = ['match d:', '  case Approved: "-"', '  case Pending(...): "-"'];
    expect(reportedBy(...left, '  case _ as r: r.by')).toEqual([]);
  });
});

describe('the variant left of a union holding the enum, whatever order its tests ran in', () => {
  const tests = (parameter: string, other: string) => [
    [
      'the variant first',
      `d: ${parameter}`,
      'if d is Approved or d is Pending(...): return "a"',
      `if d is ${other}: return "n"`,
    ],
    [
      'the member first',
      `d: ${parameter}`,
      `if d is ${other}: return "n"`,
      'if d is Approved or d is Pending(...): return "a"',
    ],
  ];
  it.each([...tests('Decision?', 'None'), ...tests('Decision | Int', 'Int')])(
    '%s (%s)',
    (_, parameter, ...exits) => {
      expect(reportedIn(parameter, ...exits, 'd.by')).toEqual([]);
      expect(reportedIn(parameter, ...exits, 'if d is Rejected(...): return "r"', '"-"')).toEqual([
        decidedCondition,
      ]);
    },
  );

  it.each([
    ['an optional', 'Decision?', 'None'],
    ['a union with Int', 'Decision | Int', 'Int'],
  ])('leaves no case for another to a match on %s', (_, type, member) => {
    const left = 'if d is Approved or d is Pending(...): return "a"';
    expect(
      reportedIn(
        `d: ${type}`,
        left,
        'match d:',
        '  case Rejected(...): "r"',
        `  case ${member}: "o"`,
      ),
    ).toEqual([]);
    expect(
      reportedIn(
        `d: ${type}`,
        'if d is Approved: return "a"',
        'match d:',
        '  case Approved: "a"',
        '  case _: "o"',
      ),
    ).toEqual([heldNoValue]);
  });
});

describe('a proof on a union of two enums', () => {
  const twoEnums = `${decision}enum Other:\n  Plain\n  Counted(n: Int)\n`;
  const body = (...lines: readonly string[]) =>
    codes(
      `${twoEnums}fn f(d: Decision | Other) -> String:\n${lines.map((line) => `  ${line}`).join('\n')}\n`,
    );

  it.each([
    ['of one’s variant reads its field', 'if d is Rejected(...): d.by', 'else: "-"'],
    ['of the other’s too', 'if d is Counted(...): d.n.toString()', 'else: "-"'],
    ['through an as name', 'match d:', '  case Rejected(...) as r: r.by', '  case _: "-"'],
  ])('%s', (_, ...lines) => {
    expect(body(...lines)).toEqual([]);
  });
});

describe('no variant left of a union’s enum member leaves its other members', () => {
  it('so a test taking the whole member decides nothing, and what fails is the rest', () => {
    expect(
      reportedIn('d: Decision?', 'if d is Decision: return "d"', 'if d == none: "n" else: "-"'),
    ).toEqual([decidedCondition]);
    expect(reportedIn('d: Decision?', 'if d is Decision: return "d"', '"n"')).toEqual([]);
  });
});

describe('a callee that may change a proven value forgets its variant', () => {
  it.each([
    ['passed by &', 'take(&e)', 'e.by'],
    ['an &self method', 'e.reset()', 'e.by'],
  ])('%s', (_, call, read) => {
    const body = ['let e = d', 'if e is Rejected(...):', `  ${call}`, `  return ${read}`, '"-"'];
    expect(reportedBy(...body)).toContain(unknownField);
  });

  it('passed by & as a stable path', () => {
    const body = [
      'let c = Case{d}',
      'if c.d is Rejected(...):',
      '  take(&c.d)',
      '  return c.d.by',
      '"-"',
    ];
    expect(reportedBy(...body)).toContain(unknownField);
  });
});

describe('an optional proved to hold one variant of its enum', () => {
  it('reads the field through ?., and not without it', () => {
    const left = 'if d is Approved or d is Pending(...): return "-"';
    expect(reportedIn('d: Decision?', left, 'd?.by ?? "n"')).toEqual([]);
    expect(reportedIn('d: Decision?', left, 'd.by')).not.toEqual([]);
  });
});

describe('a value no test proved to hold one variant reads none', () => {
  it.each([
    ['before any test', 'd.by'],
    ['where two are left', 'if d is Approved: return "-"', 'd.by'],
    [
      'where a field test failed',
      'if d is Rejected(by: "ann", ...): return "-"',
      'if d is Approved: return "-"',
      'd.since.toString()',
    ],
    ['a field another variant has', 'if d is Rejected(...): d.since.toString()', 'else: "-"'],
    [
      'of a union a test left',
      'const u: Decision | Int = d',
      'if u is Approved: return "-"',
      'u.by',
    ],
  ])('%s', (_, ...body) => {
    expect(reportedBy(...body)).toContain(unknownField);
  });

  it('after it is assigned another value', () => {
    expect(
      reportedBy('let e = d', 'if e is Rejected(...):', '  e = Approved', '  return e.by', '"-"'),
    ).toContain(unknownField);
  });
});

describe('a proven variant’s fields are read-only', () => {
  it.each([
    ['assigned', 'let e = d', 'if e is Rejected(...): e.by = "x"', 'e = d', '"-"'],
    ['passed by &', 'let e = d', 'if e is Rejected(...): take(&e.by)', 'e = d', '"-"'],
  ])('%s', (_, ...body) => {
    const text = `${decision}fn take(s: &String): s = "y"\nfn f(d: Decision) -> String:\n${body.map((line) => `  ${line}`).join('\n')}\n`;
    expect(codes(text)).toContain(readOnlyPart);
  });
});

describe('a proven variant’s fields beside its type’s members', () => {
  it('are read beside a method of the name, and clash with it where called, as a struct’s do', () => {
    const declarations = `${decision}enum Callback:\n  Idle\n  Armed(run: fn() -> String)\nfn run(self: Callback) -> String: "m"\n`;
    const body = (type: string, read: string, otherwise: string) =>
      `${declarations}fn f(c: Callback) -> ${type}:\n  if c is Armed(...): ${read}\n  else: ${otherwise}\n`;
    expect(codes(body('fn() -> String', 'c.run', 'fn(): "-"'))).toEqual([]);
    expect(codes(body('String', 'c.run()', '"-"'))).toContain(fieldOrMethod);
  });

  it('keep a private field to the module declaring it', () => {
    const lib = 'enum Secret:\n  Open\n  Kept(_code: Int)\n';
    const main =
      "import Secret from 'lib'\nfn f(s: Secret) -> Int:\n  if s is Kept(...): s._code\n  else: 0\n";
    expect(reported(main, { lib }).codes).toContain(privateField);
  });
});

describe('the variants a test left decide as a type would', () => {
  it('leave no case for another to the match', () => {
    expect(
      reportedBy(
        'if d is Approved: return "-"',
        'match d:',
        '  case Rejected(by, ...): by',
        '  case Pending(...): "p"',
      ),
    ).toEqual([]);
  });

  it('leave a variant possible a guard or a field test may have left', () => {
    expect(
      reportedBy(
        'if d is Rejected(by: "ann", ...): return "-"',
        'match d:',
        '  case Rejected(...): "r"',
        '  case Pending(...): "p"',
      ),
    ).toContain(nonExhaustive);
    expect(
      reportedBy(
        'match d:',
        '  case Approved if d == Approved: "a"',
        '  case Pending(...): "p"',
        '  case _: d.by',
      ),
    ).toContain(unknownField);
  });

  it('join what each route leaves', () => {
    expect(
      reportedBy(
        'if d is Rejected(...) or d is Pending(...): const k = 0',
        'else: return "-"',
        'match d:',
        '  case Rejected(...): "r"',
        '  case Pending(...): "p"',
      ),
    ).toEqual([]);
  });

  it('warn of a case no value left reaches', () => {
    expect(
      reportedBy(
        'if d is Approved: return "-"',
        'match d:',
        '  case Approved: "a"',
        '  case _: "x"',
      ),
    ).toEqual([heldNoValue]);
  });

  it('decide a test taking every one left, or none', () => {
    const left = 'if d is Approved or d is Pending(...): return "-"';
    expect(reportedBy(left, 'if d is Rejected(...): return "r"', '"x"')).toEqual([
      decidedCondition,
    ]);
    expect(reportedBy(left, 'if d is Approved: return "a"', '"x"')).toEqual([decidedCondition]);
  });
});

describe('an edit of an enum another module reads a variant fact of', () => {
  const header = "import Decision from 'lib'\n";
  const library = 'enum Decision { Approved, Rejected(by: String) }\n';
  const rows: readonly {
    readonly rule: string;
    readonly main: string;
    readonly edit: readonly [before: string, after: string];
    readonly reports: readonly number[];
  }[] = [
    {
      rule: 'a field renamed is no field of the proven variant',
      main: 'fn f(d: Decision) -> String:\n  if d is Rejected(...): d.by\n  else: ""\n',
      edit: ['Rejected(by: String)', 'Rejected(who: String)'],
      reports: [unknownField],
    },
    {
      rule: 'a variant added is one more a match after a test must take',
      main: 'fn f(d: Decision) -> String:\n  if d is Approved: return ""\n  match d:\n    case Rejected(by): by\n',
      edit: ['Rejected(by: String) }', 'Rejected(by: String), Expired }'],
      reports: [nonExhaustive],
    },
  ];
  it.each(rows)('$rule', ({ main, edit: [before, after], reports }) => {
    const first = stdProgramOf({ 'main.ista': header + main, lib: library });
    const second = stdProgramOf(
      { 'main.ista': header + main, lib: library.replace(before, after) },
      first,
    );
    const previous = checkedRevision(first, everyModule);
    const incremental = answered(checkedApart(second, { previous }));
    expect(incremental).toEqual(answered(checkedApart(second)));
    const seen = [...incremental.diagnostics.values()].flat().map(({ code }) => code);
    expect(seen).toEqual(expect.arrayContaining([...reports]));
  });
});

describe('a proven variant’s field read from another module', () => {
  it('runs as the module declaring the enum built it', async () => {
    const lib = 'enum Decision { Approved, Rejected(by: String) }\n';
    const outcome = await givesImporting("import Decision from 'lib'", { lib }, [
      'const d: Decision = Decision.Rejected(by: "ann")',
      'if d is Rejected(...): d.by else: "-"',
    ]);
    expect(outcome).toBe('ann');
  });
});

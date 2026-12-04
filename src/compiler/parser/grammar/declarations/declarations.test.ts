/**
 * Declaration grammar (§5.1): imports, structs (indented, braced, bare, with the indented field
 * sugar, shared or not), enums, traits, type aliases, every extern form, static functions, type
 * parameters with constraints and defaults, and the top-level-only rule for statements.
 */

import { describe, expect, it } from 'vitest';
import { reportedOnce } from '../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { parserDiagnostics } from '../../diagnostics.ts';
import {
  bodyOf,
  condition,
  declaredField,
  dumpClean,
  dumpOf,
  field,
  fieldEntry,
  int,
  lines,
  moduleOf,
  named,
  parseAs,
  part,
  reported,
  restField,
  typeBinder,
} from '../../parse.test-kit.ts';

const { expected, topLevelStatement, externWithBody } = parserDiagnostics;

const string = named('String');

describe('imports', () => {
  it.each([
    [
      "import approve, Verdict from '/pkg/purchase/approve'",
      '(ImportDeclaration [(ImportedName approve _) (ImportedName Verdict _)] "/pkg/purchase/approve")',
    ],
    [
      "import (approve, decide as decidePurchase) from '/pkg/purchase/approve'",
      '(ImportDeclaration [(ImportedName approve _) (ImportedName decide decidePurchase)] isParenthesized "/pkg/purchase/approve")',
    ],
    [
      "import * as time from '/std/time'",
      '(ImportDeclaration [(ImportedNamespace time)] "/std/time")',
    ],
    ["import * from '/std/time'", '(ImportDeclaration [(ImportedAll)] "/std/time")'],
    [
      "import (*, * as t, Duration as D) from '/std/time'",
      '(ImportDeclaration [(ImportedAll) (ImportedNamespace t) (ImportedName Duration D)] isParenthesized "/std/time")',
    ],
    [
      "import (\n  *\n  * as t\n  * as u\n  a, b\n) from '/std/time'",
      '(ImportDeclaration [(ImportedAll) (ImportedNamespace t) (ImportedNamespace u) (ImportedName a _) (ImportedName b _)] isParenthesized "/std/time")',
    ],
  ])('parses %s', (text, tree) => {
    expect(dumpClean('module', text)).toBe(moduleOf(tree));
  });

  it.each([
    ['import a from m', 'm'],
    ['import a', ''],
    ["import from '/std/time'", 'from'],
    ["import a, from '/std/time'", 'from'],
    ["import in from '/std/time'", 'in'],
  ])('reports a malformed import once: %s', (text, spanText) => {
    expect(reported('module', text)).toEqual(reportedOnce(expected.code, spanText));
  });

  it.each([
    [
      "import from '/std/time'",
      '(ImportDeclaration [(ImportedName <missing name> _)] "/std/time")',
    ],
    [
      "import a, from '/std/time'",
      '(ImportDeclaration [(ImportedName a _) (ImportedName <missing name> _)] "/std/time")',
    ],
    [
      "import in from '/std/time'",
      '(ImportDeclaration [(ImportedName <missing name> _)] "/std/time")',
    ],
  ])('reads the path of %s, whose name is still being written', (text, tree) => {
    expect(dumpOf(parseAs('module', text))).toBe(moduleOf(tree));
  });
});

describe('type declarations', () => {
  it.each([
    ['struct Marker', '(StructDeclaration Marker [] [] [])'],
    [
      'struct Req { id: Int, value: String }',
      `(StructDeclaration Req [] [${declaredField('id', int)} ${declaredField('value', string)}] [])`,
    ],
    [
      lines(
        'struct Response:',
        '    id: String',
        '    data:',
        '        value: Int',
        '        result: String',
      ),
      `(StructDeclaration Response [] [${declaredField('id', string)} ${declaredField('data', `(Fields [${fieldEntry('value', int)} ${fieldEntry('result', string)}])`)}] [])`,
    ],
    [
      'struct Node<T is Sendable & Comparable = Int> { value: T }',
      `(StructDeclaration Node [(TypeBinder _ T ${condition(part('is', named('Sendable')), part('is', named('Comparable')))} ${int})] [${declaredField('value', named('T'))}] [])`,
    ],
    [
      lines('enum Decision:', '    Approved(by: String)', '    Expired'),
      `(EnumDeclaration Decision [] [(Variant Approved [${declaredField('by', string)}]) (Variant Expired [])] [])`,
    ],
    [
      'enum Color { Red, Green, Blue }',
      '(EnumDeclaration Color [] [(Variant Red []) (Variant Green []) (Variant Blue [])] [])',
    ],
    [
      'enum Node { Group(title: String, open = false, ...children: Array<Node>) }',
      `(EnumDeclaration Node [] [(Variant Group [${declaredField('title', string)} ${declaredField('open', '_', 'false')} ${restField('children', '(NamedType [Array] [(NamedType [Node] [])])')}])] [])`,
    ],
    [
      lines(
        'enum Decision:',
        '    Rejected(',
        '        by: String',
        '        reason: String',
        '    )',
      ),
      `(EnumDeclaration Decision [] [(Variant Rejected [${declaredField('by', string)} ${declaredField('reason', string)}])] [])`,
    ],
    [
      lines(
        'trait Monoid:',
        '    fn Self.zero() -> Self',
        '    fn op_add(left: Self, right: Self) -> Self',
        '    value: Int',
      ),
      `(TraitDeclaration Monoid [] [(FunctionDeclaration Self zero [] [] ${named('Self')} _) (FunctionDeclaration _ op_add [] [(Parameter left _ ${named('Self')} _) (Parameter right _ ${named('Self')} _)] ${named('Self')} _) ${field('value', int)}])`,
    ],
    [
      'type Entries<T> = Array<(String, T)>',
      `(TypeAliasDeclaration Entries [${typeBinder('T')}] (NamedType [Array] [(TupleType [${string} ${named('T')}])]))`,
    ],
    [
      'type Entries<T>= Array<T>',
      `(TypeAliasDeclaration Entries [${typeBinder('T')}] (NamedType [Array] [${named('T')}]))`,
    ],
    [
      lines('shared struct Inbox<T>:', '    backlog: Array<T>', '    queued: Int = 0'),
      `(SharedStructDeclaration Inbox [${typeBinder('T')}] [${declaredField('backlog', `(NamedType [Array] [${named('T')}])`)} ${declaredField('queued', int, '0')}] [])`,
    ],
    ['shared struct Token', '(SharedStructDeclaration Token [] [] [])'],
    [
      lines('struct Retry:', '    times: Int = 3', '    backoff = times * 2'),
      `(StructDeclaration Retry [] [${declaredField('times', int, '3')} ${declaredField('backoff', '_', '(Binary times * 2)')}] [])`,
    ],
    [
      'enum Shape { Circle(r: Float = 1.0) }',
      `(EnumDeclaration Shape [] [(Variant Circle [${declaredField('r', named('Float'), '1.0')}])] [])`,
    ],
  ])('parses %s', (text, tree) => {
    expect(dumpClean('module', text)).toBe(moduleOf(tree));
  });

  it.each([
    ['struct S { data: { n: Int = 1 } }', '1'],
    ['trait T { n: Int = 1 }', '1'],
  ])('reports a default outside a declaration once: %s', (text, spanText) => {
    expect(reported('module', text)).toEqual(
      reportedOnce(parserDiagnostics.misplacedFieldDefault.code, spanText),
    );
  });

  it.each([
    [
      'enum E { V { a: Int, b: String = "x" @JsonName{"bee"} } }',
      'V(a: Int, b: String = "x" @JsonName{"bee"})',
    ],
    ['enum E { V { a: Int, ...b: Array<Int> } }', 'V(a: Int, ...b: Array<Int>)'],
    ['enum E { V {} }', 'write V '],
  ])("refuses a variant's fields in braces once, naming what to write: %s", (text, corrected) => {
    const { diagnostics } = parseAs('module', text);
    expect(diagnostics.map((diagnostic) => diagnostic.code)).toEqual([
      parserDiagnostics.bracedVariant.code,
    ]);
    expect(diagnostics[0]?.message).toContain(corrected);
  });

  it("reads a variant's field type on its line, never as an indented block of fields", () => {
    expect(reported('module', 'enum E:\n  V(a:\n  B').codes).toEqual([
      expected.code,
      parserDiagnostics.unclosedBracket.code,
    ]);
  });

  it('reads `shared` as a name where no `struct` follows it', () => {
    expect(dumpClean('module', 'const shared = 1')).toBe(
      moduleOf('(VariableDeclaration [(NamePattern [shared] [])] _ 1)'),
    );
  });
});

describe('externs and functions', () => {
  it.each([
    [
      'extern fn chargeCard(id: String) -> Result<String>',
      `(FunctionDeclaration isExtern _ chargeCard [] [(Parameter id _ ${string} _)] (NamedType [Result] [${string}]) _)`,
    ],
    [
      'extern approvalDeadline: Duration',
      `(ExternConstantDeclaration approvalDeadline ${named('Duration')})`,
    ],
    [
      'extern sendable struct Queue<T is Sendable>',
      `(ExternStructDeclaration sendable Queue [${typeBinder('T', condition(part('is', named('Sendable'))))}] [] [])`,
    ],
    [
      'extern shared struct Slot<T>',
      `(ExternStructDeclaration shared Slot [${typeBinder('T')}] [] [])`,
    ],
    ['extern live struct Socket', '(ExternStructDeclaration live Socket [] [] [])'],
    ['extern struct Zone', '(ExternStructDeclaration _ Zone [] [] [])'],
    [
      'extern shared struct Future<T, K in Persistence>:\n  type Mode = K',
      `(ExternStructDeclaration shared Future [${typeBinder('T')} ${typeBinder('K', condition(part('in', named('Persistence'))))}] [] [(AssociatedType Mode ${named('K')})])`,
    ],
    [
      'fn Duration.zero() -> Duration: Duration{value: 0}',
      `(FunctionDeclaration Duration zero [] [] ${named('Duration')} ${bodyOf(`(StructLiteral ${named('Duration')} [(FieldInitializer value 0)])`)})`,
    ],
    ['const limit: Int = 50_000', `(VariableDeclaration [(NamePattern [limit] [])] ${int} 50000)`],
  ])('parses %s', (text, tree) => {
    expect(dumpClean('module', text)).toBe(moduleOf(tree));
  });

  it.each([
    ['extern fn f(): 1', externWithBody, '1'],
    ['fn f', expected, ''],
    ['let x = 1', topLevelStatement, 'let x = 1'],
    ['live fn(x): x', topLevelStatement, 'live fn(x): x'],
    ['M fn(x): x', topLevelStatement, 'M'],
    ['M fn x: x', topLevelStatement, 'M'],
  ])('reports %s once', (text, diagnostic, spanText) => {
    expect(reported('module', text)).toEqual(reportedOnce(diagnostic.code, spanText));
  });
});

describe('getters (§5.2)', () => {
  it.each([
    ['fn get full(self: P) -> Int: 1', '(FunctionDeclaration isGetter _ full '],
    ['fn get get(self: P) -> Int: 1', '(FunctionDeclaration isGetter _ get '],
    ['live fn get full<T>(self: P<T>) -> T: self.t', '(FunctionDeclaration isGetter live _ full '],
    ['fn get(self: P) -> Int: 1', '(FunctionDeclaration _ get '],
    ['fn get<T>(self: P<T>) -> T: self.t', '(FunctionDeclaration _ get '],
    ['fn get.zero() -> get: get{}', '(FunctionDeclaration get zero '],
    ['fn f():\n  const g = fn get: get > 0', '(Lambda _ [(Parameter get '],
  ])('reads %s', (text, tree) => {
    expect(dumpClean('module', text)).toContain(tree);
  });

  it.each([
    ['trait T:\n  fn get size(self: Self) -> Int', parserDiagnostics.misplacedGetter, 'get'],
    ['extern fn get size(self: Int) -> Int', parserDiagnostics.misplacedGetter, 'get'],
    ['fn get Box.size(self: Box) -> Int: 1', parserDiagnostics.misplacedGetter, 'get'],
    [
      'fn f():\n  fn get g(self: Int) -> Int: 1',
      parserDiagnostics.declarationInBlock,
      'fn get g(self: Int) -> Int: 1',
    ],
  ])('reports a getter in %s once', (text, diagnostic, spanText) => {
    expect(reported('module', text)).toEqual(reportedOnce(diagnostic.code, spanText));
  });
});

describe('member type parameters (§8.1)', () => {
  it.each([
    [
      'fn describe<S in Status>(s: S): s',
      `[${typeBinder('S', condition(part('in', named('Status'))))}]`,
    ],
    [
      'struct Entry<S, K in "a" | "b">:\n  key: K',
      `[${typeBinder('S')} ${typeBinder('K', condition(part('in', '(UnionType [(LiteralType "a") (LiteralType "b")])')))}]`,
    ],
  ])('reads `name in Type` in %j', (text, parameters) => {
    expect(dumpClean('module', text)).toContain(parameters);
  });

  it.each([
    ['fn f<S in Status is Stringable>(): 1', 'is Stringable'],
    ['fn f<S in Status is A & B = C>(): 1', 'is A & B'],
  ])('reports a constraint beside the membership in %j once', (text, spanText) => {
    expect(reported('module', text)).toEqual(
      reportedOnce(parserDiagnostics.memberParameterAlone.code, spanText),
    );
  });
});

describe('member-bounded associated types (§8.2)', () => {
  it('reads `type Name in Type` in a trait', () => {
    expect(dumpClean('module', 'trait Waits:\n  type Mode in Persistence')).toContain(
      `(RequiredAssociatedType ${typeBinder('Mode', condition(part('in', named('Persistence'))))})`,
    );
  });

  it('reports a constraint beside the membership once', () => {
    expect(reported('module', 'trait Waits:\n  type Mode in Persistence is Stringable')).toEqual(
      reportedOnce(parserDiagnostics.memberParameterAlone.code, 'is Stringable'),
    );
  });
});

describe('extern struct bodies (§17.2)', () => {
  it('reports a field, the host having fields of its own', () => {
    expect(reported('module', 'extern struct Zone:\n  name: String\n  type Mode = "live"')).toEqual(
      reportedOnce(parserDiagnostics.externStructField.code, 'name: String'),
    );
  });
});

describe('variance words', () => {
  it('reads `gives` and `takes` before a name or a pack', () => {
    expect(dumpClean('module', 'extern struct F<gives T, takes U, gives ...A>')).toContain(
      '[(TypeBinder gives T _ _) (TypeBinder takes U _ _) (TypeBinder gives isPack A _ _)]',
    );
  });

  it('reads a parameter named `gives` as a name', () => {
    expect(dumpClean('module', 'struct S<gives>')).toContain(`[${typeBinder('gives')}]`);
  });

  it('reports two variance words once, over both', () => {
    expect(reported('module', 'struct S<gives takes T>')).toEqual(
      reportedOnce(parserDiagnostics.twoVariances.code, 'gives takes'),
    );
  });
});

describe('type parameter packs', () => {
  it('reads `...A` as a pack, beside plain type parameters', () => {
    expect(dumpClean('module', 'fn logged<...A, R>(f: fn(...A) -> R): f')).toContain(
      `[(TypeBinder _ isPack A _ _) ${typeBinder('R')}]`,
    );
  });
});

describe('context constants (proposal 9)', () => {
  it.each([
    ['ista const verdicts = Inbox.create()', '(ContextConstantDeclaration verdicts _ '],
    ['ista const count: Int = 0', `(ContextConstantDeclaration count ${int} 0)`],
  ])('parses %s', (text, tree) => {
    expect(dumpClean('module', text)).toContain(tree);
  });

  it('reports a head of a top-level const whose kind is live, once', () => {
    expect(reported('module', 'live const count = 0')).toEqual(
      reportedOnce(parserDiagnostics.contextConstantWord.code, 'live const'),
    );
  });

  it('reports a modifier a context constant takes none of as any head does', () => {
    expect(reported('module', 'extern ista const count = 0')).toEqual(
      reportedOnce(parserDiagnostics.misplacedModifier.code, 'extern'),
    );
    expect(reported('module', 'ista ista const count = 0')).toEqual(
      reportedOnce(parserDiagnostics.repeatedModifier.code, 'ista'),
    );
  });

  it('allows one only at the top level', () => {
    expect(reported('module', 'fn f():\n  ista const count = 0')).toEqual(
      reportedOnce(parserDiagnostics.declarationInBlock.code, 'ista const count = 0'),
    );
  });
});

describe('conditions in the new spellings (proposal 22)', () => {
  const point = named('Point');

  it.each([
    [
      'shape Priced<T> { price: T, [_]: within Int }',
      `(ShapeDeclaration Priced [${typeBinder('T')}] (Fields [${fieldEntry('price', named('T'))} (FieldEntry (OtherFields) ${condition(part('within', int))})]))`,
    ],
    [
      'fn f<T: Point, U extends Point and Named>(t: T): t',
      `(FunctionDeclaration _ f [${typeBinder('T', condition(part('_', point)))} ${typeBinder('U', condition(part('extends', point), part('_', named('Named'))))}] [(Parameter t _ ${named('T')} _)] _ (Block [(ExpressionStatement t)]))`,
    ],
    [
      'fn f<T: None or extends Point>(t: T): t',
      `(FunctionDeclaration _ f [${typeBinder('T', `(Condition [[${part('_', named('None'))}] [${part('extends', point)}]])`)}] [(Parameter t _ ${named('T')} _)] _ (Block [(ExpressionStatement t)]))`,
    ],
  ])('parses %s', (text, tree) => {
    expect(dumpOf(parseAs('module', text))).toBe(moduleOf(tree));
  });
});

/**
 * The trees the declaration grammar (§5.1) parses to: imports, structs (indented, braced, bare, with
 * the indented field sugar, shared or not), enums, traits, type aliases, every extern form, static
 * functions, type parameters with constraints and defaults. What a malformed declaration reports is
 * a conformance test (test/conformance/05-declarations/, 07-…/01-variables/, 13-…/01-modules/, …).
 */

import { describe, expect, it } from 'vitest';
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
  restField,
  typeBinder,
} from '../../parse.test-kit.ts';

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
      'struct Node<T: Sendable & Comparable = Int> { value: T }',
      `(StructDeclaration Node [(TypeBinder _ T ${condition(part('_', `(MeetType [${named('Sendable')} ${named('Comparable')}])`))} ${int})] [${declaredField('value', named('T'))}] [])`,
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
      `(TraitDeclaration Monoid [] [(FunctionDeclaration Self zero [] [] ${named('Self')} _) (FunctionDeclaration _ op_add [] [(Parameter _ left _ ${named('Self')} _) (Parameter _ right _ ${named('Self')} _)] ${named('Self')} _) ${field('value', int)}])`,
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
    [
      'enum E { V { a: Int, b: String = "x" @JsonName{"bee"} } }',
      'V(a: Int, b: String = "x" @JsonName{"bee"})',
    ],
    ['enum E { V { a: Int, ...b: Array<Int> } }', 'V(a: Int, ...b: Array<Int>)'],
    ['enum E { V {} }', 'write V '],
  ])("names what to write for a variant's fields in braces: %s", (text, corrected) => {
    const [diagnostic] = parseAs('module', text).diagnostics;
    expect(diagnostic?.message).toContain(corrected);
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
      `(FunctionDeclaration isExtern _ chargeCard [] [(Parameter _ id _ ${string} _)] (NamedType [Result] [${string}]) _)`,
    ],
    [
      'extern approvalDeadline: Duration',
      `(ExternConstantDeclaration approvalDeadline ${named('Duration')})`,
    ],
    [
      'extern sendable struct Queue<T: Sendable>',
      `(ExternStructDeclaration sendable Queue [${typeBinder('T', condition(part('_', named('Sendable'))))}] [] [])`,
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
});

describe('getters (§5.2)', () => {
  it.each([
    ['fn get full(self: P) -> Int: 1', '(FunctionDeclaration isGetter _ full '],
    ['fn get get(self: P) -> Int: 1', '(FunctionDeclaration isGetter _ get '],
    ['live fn get full<T>(self: P<T>) -> T: self.t', '(FunctionDeclaration isGetter live _ full '],
    ['fn get(self: P) -> Int: 1', '(FunctionDeclaration _ get '],
    ['fn get<T>(self: P<T>) -> T: self.t', '(FunctionDeclaration _ get '],
    ['fn get.zero() -> get: get{}', '(FunctionDeclaration get zero '],
    ['fn f():\n  const g = fn get: get > 0', '(Lambda _ [(Parameter _ get '],
    ['trait T:\n  fn get size(self: Self) -> Int', '(FunctionDeclaration isGetter _ size '],
  ])('reads %s', (text, tree) => {
    expect(dumpClean('module', text)).toContain(tree);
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

  it('reads a bound after the membership, joined by `and`', () => {
    expect(dumpClean('module', 'fn f<S in Status and Stringable>(): 1')).toContain(
      typeBinder('S', condition(part('in', named('Status')), part('_', named('Stringable')))),
    );
  });
});

describe('member-bounded associated types (§8.2)', () => {
  it('reads `type Name in Type` in a trait', () => {
    expect(dumpClean('module', 'trait Waits:\n  type Mode in Persistence')).toContain(
      `(RequiredAssociatedType ${typeBinder('Mode', condition(part('in', named('Persistence'))))})`,
    );
  });

  it('reads a bound after the membership, joined by `and`', () => {
    expect(
      dumpClean('module', 'trait Waits:\n  type Mode in Persistence and Stringable'),
    ).toContain(
      typeBinder(
        'Mode',
        condition(part('in', named('Persistence')), part('_', named('Stringable'))),
      ),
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
});

describe('type parameter packs', () => {
  it('reads `...A` as a pack, beside plain type parameters', () => {
    expect(dumpClean('module', 'fn logged<...A, R>(esc f: fn(...A) -> R): f')).toContain(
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
});

describe('an implements clause', () => {
  it.each([
    [
      'struct Version implements Comparable & Stringable { major: Int }',
      '(StructDeclaration Version [] (Condition [[(ConditionPart _ (MeetType [(NamedType [Comparable] []) (NamedType [Stringable] [])]))]]) [(DeclaredField major (NamedType [Int] []) _)] [])',
    ],
    [
      'enum Level<T> implements Stringable and Inert { Low, High }',
      '(EnumDeclaration Level [(TypeBinder _ T _ _)] (Condition [[(ConditionPart _ (NamedType [Stringable] [])) (ConditionPart _ (NamedType [Inert] []))]]) [(Variant Low []) (Variant High [])] [])',
    ],
    [
      'extern sendable struct Queue<T> implements Sendable',
      '(ExternStructDeclaration sendable Queue [(TypeBinder _ T _ _)] (Condition [[(ConditionPart _ (NamedType [Sendable] []))]]) [] [])',
    ],
  ])('parses %s on its head', (text, tree) => {
    expect(dumpClean('module', text)).toBe(moduleOf(tree));
  });

  it('reads `implements` on the next line as a name of its own', () => {
    expect(dumpClean('module', 'struct Tag\nfn implements() -> Int: 1')).not.toContain('Condition');
  });
});

describe('an extends clause', () => {
  it.each([
    [
      'trait Ordered extends Comparable & Stringable:\n    fn rank(self: Self) -> Int',
      '(TraitDeclaration Ordered [] (Condition [[(ConditionPart _ (MeetType [(NamedType [Comparable] []) (NamedType [Stringable] [])]))]]) [(FunctionDeclaration _ rank [] [(Parameter _ self _ (NamedType [Self] []) _)] (NamedType [Int] []) _)])',
    ],
    [
      'trait Shown<T> extends Convertible<T> and Stringable',
      '(TraitDeclaration Shown [(TypeBinder _ T _ _)] (Condition [[(ConditionPart _ (NamedType [Convertible] [(NamedType [T] [])])) (ConditionPart _ (NamedType [Stringable] []))]]) [])',
    ],
    [
      'shape LineItem extends Priced { qty: Int }',
      '(ShapeDeclaration LineItem [] (Condition [[(ConditionPart _ (NamedType [Priced] []))]]) (Fields [(FieldEntry qty (Condition [[(ConditionPart _ (NamedType [Int] []))]]))]))',
    ],
  ])('parses %s on its head', (text, tree) => {
    expect(dumpClean('module', text)).toBe(moduleOf(tree));
  });

  it('reads `extends` on the next line as a name of its own', () => {
    expect(dumpClean('module', 'trait Tag\nfn extends() -> Int: 1')).not.toContain('Condition');
  });
});

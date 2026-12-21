import { describe, expect, it } from 'vitest';
import { codesIn } from '../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { checkerDiagnostics } from '../diagnostics/index.ts';
import type { Denotation } from '../surface/denotation.ts';
import { typeText } from '../types/text/type-text.ts';
import { intType, stringType } from '../types/type/primitives.ts';
import { tupleType } from '../types/type/tuples.ts';
import { checkedMain } from './lookup.test-kit.ts';

const text = `struct Pair { first: Int, second: Int }
fn Pair.zero() -> Pair: Pair{first: 0, second: 0}
fn total(self: Pair) -> Int: self.first + self.second
fn sum(a: Int, b: Int = 1) -> Int: a + b
fn main() -> Int:
  const first = 1
  const p = Pair{first, second: 2}
  match p:
    case Pair{first, second as s}: sum(first, b: s)
    case _: p.total()
fn Pair.from(n: Int) -> Pair: Pair{first: n, second: n}
fn converted() -> Pair: Pair(3)
trait Measured:
  size: Int
  fn measure(self: Self) -> Int
  fn Self.unit() -> Self
fn measuredSize<T: Measured>(t: T) -> Int: t.size + t.measure()
`;

/** The name a declaration is declared with, or its kind where it has none to show. */
function declaredName(declared: Denotation['declared']): string {
  switch (declared.kind) {
    case 'field':
      return declared.field.name;
    case 'function':
      return declared.declaration.name.text;
    case 'variable':
      return declared.entity.name.text;
    case 'variant':
      return declared.entity.variant.name.text;
    default:
      return declared.kind;
  }
}

/** What each denotation declares, by kind and name, with its type's text. */
function described(denotations: readonly Denotation[]): readonly string[] {
  return denotations.map(
    ({ declared, type }) =>
      `${declared.kind} ${declaredName(declared)}: ${type === undefined ? '-' : typeText(type)}`,
  );
}

describe('what an identifier denotes', () => {
  const { checker, module, named, first } = checkedMain(text);
  const at = (name: string, nth: number) =>
    described(checker.lookup.denotationsOf(module, named(name, nth)));

  it('answers a shorthand with its field and its variable', () => {
    expect(at('first', 4)).toEqual(['field first: Int', 'variable first: 1']);
    expect(at('first', 5)).toEqual(['field first: Int', 'variable first: Int']);
  });

  it("answers a field's declaring name, a read and a literal's name with the field", () => {
    expect(at('first', 0)).toEqual(['field first: Int']);
    expect(at('first', 1)).toEqual(['field first: Int']);
    expect(at('first', 2)).toEqual(['field first: Int']);
  });

  it('answers a call, a method call and a named argument with what the call resolved to', () => {
    expect(at('sum', 1)).toEqual(['function sum: -']);
    expect(at('total', 1)).toEqual(['function total: -']);
    expect(at('b', 2)).toEqual(['variable b: Int']);
  });

  it("answers a static's and a trait's function by its declaring name", () => {
    expect(at('zero', 0)).toEqual(['function zero: -']);
    expect(at('measure', 0)).toEqual(['function measure: -']);
  });

  it('answers a conversion with its type and the function converting', () => {
    expect(at('Pair', 11)).toEqual(['type type: Pair', 'function from: -']);
  });

  it("answers a parameter's declaring name with its signature's type", () => {
    expect(at('a', 0)).toEqual(['variable a: Int']);
  });

  it('answers a written type with the type it denotes', () => {
    const written = first('NamedType');
    const type = written && checker.lookup.typeOfNode(module, written);
    expect(type && typeText(type)).toBe('Int');
  });

  it('lists the fields, methods and static functions of a type', () => {
    const pair = checker.lookup.denotationsOf(module, named('Pair', 0))[0]?.type;
    const members = pair && checker.lookup.accessibleMembersOf(module, pair);
    expect(members?.fields.map(({ name }) => name)).toEqual(['first', 'second']);
    expect(members?.methods.map(({ name }) => name)).toEqual(['total']);
    expect(members?.statics.map(({ name }) => name.text)).toEqual(['zero', 'from']);
  });

  it('resolves the written callable variable and its named argument independently', () => {
    const subject = checkedMain(
      'struct Box { value: Int }\nfn op_call(self: Box, n: Int) -> Int: self.value + n\nfn invoke(b: Box) -> Int: b(n: 5)',
    );
    expect(subject.checker.diagnosticsOf(subject.module)).toEqual([]);
    const names = (word: string, nth: number) =>
      described(subject.checker.lookup.denotationsOf(subject.module, subject.named(word, nth)));
    expect(names('b', 1)).toEqual(['variable b: Box']);
    expect(names('n', 2)).toEqual(['variable n: Int']);
  });

  it("lists a tuple's elements by position as its fields", () => {
    const members = checker.lookup.accessibleMembersOf(module, tupleType([intType, stringType]));
    expect(members.fields.map(({ name, type }) => `${name}: ${typeText(type)}`)).toEqual([
      '0: Int',
      '1: String',
    ]);
  });

  it('answers a tag read from a value with the method its template calls', () => {
    const tagged = checkedMain(
      'struct Db { prefix: String }\nfn query(self: Db, parts: Array<String>, n: Int) -> String: self.prefix\nfn main() -> String: Db{prefix: ">"}.query`a${1}`\n',
    );
    expect(tagged.checker.diagnosticsOf(tagged.module)).toEqual([]);
    const call = tagged.checker.lookup.denotationsOf(tagged.module, tagged.named('query', 1));
    expect(described(call)).toEqual(['function query: -']);
  });

  it('lists what the constraints on a type parameter require', () => {
    const t = checker.lookup.denotationsOf(module, named('t', 1))[0]?.type;
    const members = t && checker.lookup.accessibleMembersOf(module, t);
    expect(members?.fields.map(({ name }) => name)).toEqual(['size']);
    expect(members?.methods.map(({ name }) => name)).toEqual(['measure']);
    expect(members?.statics.map(({ name }) => name.text)).toEqual(['unit']);
  });
});

/** A variant without fields called with `()`, warned of yet still checked (§5.3). */
const fieldlessCalled = checkerDiagnostics.fieldlessCalled.code;

describe('what a called variant denotes', () => {
  const { checker, module, named } = checkedMain(
    `enum Opt<T> { Some(value: T), Empty }
fn main() -> (Opt<Int>, Opt<Int>, Opt<Int>, Opt<Int>): (Some(value: 1), Opt.Some(2), Empty(), Opt.Empty())
`,
  );
  const at = (name: string, nth: number) =>
    described(checker.lookup.denotationsOf(module, named(name, nth)));

  it('answers its name with the variant, of the enum type the call has', () => {
    expect(codesIn(checker.diagnosticsOf(module))).toEqual([fieldlessCalled, fieldlessCalled]);
    expect(at('Some', 1)).toEqual(['variant Some: Opt<Int>']);
    expect(at('Some', 2)).toEqual(['variant Some: Opt<Int>']);
    expect(at('Empty', 1)).toEqual(['variant Empty: Opt<Int>']);
    expect(at('Empty', 2)).toEqual(['variant Empty: Opt<Int>']);
  });

  it('answers a named argument with the field it gives', () => {
    expect(at('value', 1)).toEqual(['field value: Int']);
  });

  it('answers each pass of a field loop with the enum type that pass made', () => {
    const looped = checkedMain(
      `enum Opt<T> { Some(value: T), Empty }
struct Pair { a: Int, b: String }
fn f(p: Pair):
  for k, v in ...p:
    const x = Opt.Some(value: v)
    const y: Opt<Int> = Opt.Empty()
    _ = k
    _ = x
    _ = y
`,
    );
    const atLoop = (name: string, nth: number) =>
      described(looped.checker.lookup.denotationsOf(looped.module, looped.named(name, nth)));
    expect(codesIn(looped.checker.diagnosticsOf(looped.module))).toEqual([fieldlessCalled]);
    expect(atLoop('Some', 1)).toEqual(['variant Some: Opt<Int>', 'variant Some: Opt<String>']);
    expect(atLoop('value', 1)).toEqual(['field value: Int', 'field value: String']);
    expect(atLoop('Empty', 1)).toEqual(['variant Empty: Opt<Int>']);
  });
});

describe('what a function imported or named through a module denotes', () => {
  it("is the module's own function, not a prelude function of that name", () => {
    const lib = 'struct Note { text: String }\nfn read(self: Note) -> String: self.text\n';
    const imported = checkedMain(
      `from '/pkg/lib' import Note, read\nfn main() -> String: Note{text: "a"}.read()\n`,
      { lib },
    );
    expect(
      described(imported.checker.lookup.denotationsOf(imported.module, imported.named('read', 0))),
    ).toEqual(['function read: -']);
  });
});

describe('what a callee given type arguments denotes', () => {
  const { checker, module, named } = checkedMain(
    `struct Box<T> { item: T }
fn Box.of<T>(item: T) -> Box<T>: Box{item}
fn wrap<T>(item: T) -> Box<T>: Box{item}
fn wrap(a: String, b: String) -> Box<String>: Box{item: a + b}
fn mapped<T, U>(self: Box<T>, f: fn(T) -> U) -> Box<U>: Box{item: f(self.item)}
enum Opt<T> { Some(value: T), Empty }
fn main(b: Box<Int>) -> (Box<Int>, Box<Int>, Box<String>, Opt<Int>):
  (wrap<Int>(1), Box.of<Int>(2), b.mapped<Int, String>(fn(n): "x"), Opt.Some<Int>(4))
`,
  );
  const at = (name: string, nth: number) =>
    described(checker.lookup.denotationsOf(module, named(name, nth)));

  it('answers it as its call resolved, plain, static, a method or a variant', () => {
    expect(checker.diagnosticsOf(module)).toEqual([]);
    expect(at('wrap', 2)).toEqual(['function wrap: -']);
    expect(at('of', 1)).toEqual(['function of: -']);
    expect(at('mapped', 1)).toEqual(['function mapped: -']);
    expect(at('Some', 1)).toEqual(['variant Some: Opt<Int>']);
  });
});

describe('what a struct without fields given type arguments denotes', () => {
  const { checker, module, named, first } = checkedMain(
    `struct Tag<T>
struct Settings { retries: Int, region: String }
struct Keyed<S: {}, K in keyof(S)>
@Tag<Int>
fn main() -> Tag<Int>:
  const keyed = Keyed<Settings, "region">
  _ = keyed
  Tag<Int>
`,
  );

  it('answers its name with the type of that instance, as a value or an annotation', () => {
    expect(checker.diagnosticsOf(module)).toEqual([]);
    expect(described(checker.lookup.denotationsOf(module, named('Tag', 1)))).toEqual([
      'type type: Tag<Int>',
    ]);
    expect(described(checker.lookup.denotationsOf(module, named('Tag', 3)))).toEqual([
      'type type: Tag<Int>',
    ]);
  });

  it('answers a key given as its type argument with the field it names', () => {
    const key = first('StringLiteral');
    expect(key && described(checker.lookup.keyDenotationsOf(module, key))).toEqual([
      'field region: String',
    ]);
  });
});

describe("what a field's declaring name in a struct type denotes", () => {
  const at = (source: string, name: string, nth: number) => {
    const { checker, module, named } = checkedMain(source);
    return described(checker.lookup.denotationsOf(module, named(name, nth)));
  };

  it('is the field, in a plain alias', () => {
    expect(at('type P = { x: Int }\nfn main(p: P) -> Int: p.x\n', 'x', 0)).toEqual([
      'field x: Int',
    ]);
  });

  it("is the field, in a recursive alias's body", () => {
    const list = 'type List = { head: Int, tail: List? }\nfn main(l: List) -> Int: l.head\n';
    expect(at(list, 'head', 0)).toEqual(['field head: Int']);
    expect(at(list, 'tail', 0)).toEqual(['field tail: List?']);
  });

  it('is the field, beside a mapped member', () => {
    const mapped =
      'type Mapped<S: {}> = { id: String, [F in keyof(S)]: S[F] }\nfn main(m: Mapped<{ n: Int }>) -> String: m.id\n';
    expect(at(mapped, 'id', 0)).toEqual(['field id: String']);
  });
});

describe("what a shape entry's declaring name denotes", () => {
  const { checker, module, named } = checkedMain(
    'fn metaId<S: { meta: { id: Int }? }>(s: S) -> Int?: s.meta?.id\nfn getOpt<T: { value: Int? }>(t: T) -> Int?: t.value\n',
  );
  const at = (name: string, nth: number) =>
    described(checker.lookup.denotationsOf(module, named(name, nth)));

  it('is the field with the type its bound gives', () => {
    expect(at('value', 0)).toEqual(['field value: Int?']);
  });

  it('is the field a read through it gives, where its condition bounds no type', () => {
    expect(at('meta', 0)).toEqual(['field meta: S["meta"]']);
  });
});

describe("what a read through a rest binding's field denotes", () => {
  const { checker, module, named } = checkedMain(
    'struct Page { views: Int, draft: Bool }\nfn bound(p: Page) -> Int:\n  const struct{draft, ...rest} = p\n  rest.views\nfn matched(p: Page) -> Int:\n  match p:\n    case Page{draft, ...rest}: rest.views\n',
  );
  const declaringNodeOf = (nth: number) => {
    const [denotation] = checker.lookup.denotationsOf(module, named('views', nth));
    return denotation?.declared.kind === 'field'
      ? denotation.declared.field.declared?.node
      : undefined;
  };

  it('is the field of the struct it was taken from, as declared there', () => {
    const declared = declaringNodeOf(0);
    expect(declared).toBeDefined();
    expect(declaringNodeOf(1)).toBe(declared);
    expect(declaringNodeOf(2)).toBe(declared);
  });
});

describe("what a read through a mapped type's field denotes", () => {
  const declaringNodesOf = (value: string) => {
    const { checker, module, named } = checkedMain(
      `trait Node:\n  type Data\nstruct Field<T>:\n  value: T?\n  type Data = T\nstruct Page { views: Field<Int>, draft: Field<Bool> }\ntype Read<S: { [_]: Node }> = { [F in keyof(S)]: ${value} }\nfn read(r: Read<Page>):\n  _ = r.views\n`,
    );
    return [0, 1].map((nth) => {
      const [denotation] = checker.lookup.denotationsOf(module, named('views', nth));
      return denotation?.declared.kind === 'field'
        ? denotation.declared.field.declared?.node
        : undefined;
    });
  };

  it.each(['S[F]', 'S[F].Data', 'Array<S[F]>', 'Field<S[F].Data>', 'Int'])(
    'is the field of the struct its keys come from, its value %s reading it or not',
    (value) => {
      const [declared, read] = declaringNodesOf(value);
      expect(declared).toBeDefined();
      expect(read).toBe(declared);
    },
  );

  it('is the field of the struct its keys come from through an alias of them', () => {
    const { checker, module, named } = checkedMain(
      'struct A { a: Int }\ntype Keys<S: { [_]: Int }> = keyof(S)\ntype Read<S: { [_]: Int }> = { [F in Keys<S>]: Int }\nfn read(r: Read<A>) -> Int: r.a\n',
    );
    const [declaration, read] = [0, 1].map((nth) => {
      const [denotation] = checker.lookup.denotationsOf(module, named('a', nth));
      return denotation?.declared.kind === 'field'
        ? denotation.declared.field.declared?.node
        : undefined;
    });
    expect(declaration).toBeDefined();
    expect(read).toBe(declaration);
  });

  it('is the field of whichever struct its keys come from, in a union of keys', () => {
    const { checker, module, named } = checkedMain(
      'struct A { a: Int }\nstruct B { b: Int }\ntype Both<S: { [_]: Int }, T: { [_]: Int }> = { [F in keyof(S) | keyof(T)]: Int }\nfn read(r: Both<A, B>) -> Int: r.a + r.b\n',
    );
    for (const name of ['a', 'b']) {
      const [declaration, read] = [0, 1].map((nth) => {
        const [denotation] = checker.lookup.denotationsOf(module, named(name, nth));
        return denotation?.declared.kind === 'field'
          ? denotation.declared.field.declared?.node
          : undefined;
      });
      expect(declaration).toBeDefined();
      expect(read).toBe(declaration);
    }
  });
});

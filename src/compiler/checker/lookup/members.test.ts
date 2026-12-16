import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../binder/bind.test-kit.ts';
import { idOf } from '../../program/program.test-kit.ts';
import type { MemberAccess } from '../../syntax/expressions/access/index.ts';
import { nodesUnder } from '../../syntax/tree/traversal.ts';
import { checkedApart, reportedErrorCodes } from '../check.test-kit.ts';
import { intType, stringType } from '../types/type/primitives.ts';
import { tupleType } from '../types/type/tuples.ts';

describe('accessibleMembersOf', () => {
  it("finds a type's methods and getters once per module and type, however many ask", () => {
    const computed: unknown[] = [];
    const checker = checkedApart(stdProgramOf({ 'main.ista': 'fn main(): pass\n' }), {
      observe: (table, key) => {
        if (table === 'every member') {
          computed.push(key);
        }
      },
    });
    const module = idOf('main.ista');
    checker.lookup.accessibleMembersOf(module, tupleType([intType, stringType]));
    checker.lookup.accessibleMembersOf(module, tupleType([intType, stringType]));
    checker.lookup.accessibleMembersOf(module, tupleType([stringType, intType]));
    expect(computed).toHaveLength(2);
  });

  it.each([
    [
      'a union of structs naming one field',
      'struct Circle { kind: "circle", r: Float }\nstruct Rect { w: Float, kind: "rect" }\nfn kind(x: Circle | Rect) -> String: x.kind\n',
    ],
    [
      'a union of shared structs, read with ->',
      'shared struct Acc { id: Int, owner: String }\nshared struct Dev { model: String, id: Int }\nfn idOf(x: Acc | Dev) -> Int: x->id\n',
    ],
    [
      'a type parameter under a union condition',
      'fn kindOf<S: { kind: "circle", r: Float } | { kind: "rect", w: Float }>(s: S) -> String: s.kind\n',
    ],
    [
      'a type parameter bounded by an optional struct, read through ?.',
      'struct Point { x: Int, y: Int }\nfn pointX<T: Point?>(t: T) -> Int?: t?.x\n',
    ],
    [
      'a type parameter bounded by an optional struct, narrowed',
      'struct Point { x: Int, y: Int }\nfn f<T: Point?>(t: T) -> Int:\n  if t is none: 0 else: t.x\n',
    ],
  ])('lists every field a read checks through %s', (_, text) => {
    expect(reportedErrorCodes(text)).toEqual([]);
    const reads = membersAtEveryAccess(text);
    expect(reads).not.toEqual([]);
    for (const { access, members } of reads) {
      expect(members.fields.map(({ name }) => name)).toContain(access.member.text);
    }
  });

  it('lists only the fields every member of a union names', () => {
    const reads = membersAtEveryAccess(
      'struct Circle { kind: "circle", r: Float }\nstruct Rect { w: Float, kind: "rect" }\nfn kind(x: Circle | Rect) -> String: x.kind\n',
    );
    expect(reads.map(({ members }) => members.fields.map(({ name }) => name))).toEqual([['kind']]);
  });

  it.each([
    [
      'a getter',
      "import Decimal from '/std/decimal'\n" +
        'fn get amount(self: Decimal) -> String: "a"\nconst price = 1.234567890123456789\nfn main() -> String: price.amount\n',
      'getters',
    ],
    [
      'a method',
      "import Decimal from '/std/decimal'\n" +
        'fn currency(self: Decimal) -> String: "c"\nfn main() -> String:\n  const p = 1.234567890123456789\n  p.currency()\n',
      'methods',
    ],
  ] as const)(
    'lists %s of Decimal through a constant of exact digits, as its read takes it',
    (_, text, kind) => {
      expect(reportedErrorCodes(text)).toEqual([]);
      const reads = membersAtEveryAccess(text);
      const listed = reads.map(({ access, members }) =>
        members[kind].some(({ name }) => name === access.member.text),
      );
      expect(listed).toEqual([true]);
    },
  );
});

/**
 * The members listed at each member access of `main.ista`, through each type its target reads as,
 * or the base of the optional chain it is a link of.
 */
function membersAtEveryAccess(text: string) {
  const program = stdProgramOf({ 'main.ista': text });
  const module = idOf('main.ista');
  const checker = checkedApart(program);
  const tree = program.modules.get(module)?.tree;
  const accesses = tree
    ? nodesUnder(tree, tree.root).filter(
        (node): node is MemberAccess => node.kind === 'MemberAccess',
      )
    : [];
  return accesses.flatMap((access) => {
    const body = checker.lookup.bodyHolding(module, access);
    const base = body?.chainOf(access)?.base;
    const receivers = base === undefined ? (body?.typesOf(access.target) ?? []) : [base];
    return receivers.map((receiver) => ({
      access,
      members: checker.lookup.accessibleMembersOf(module, receiver, access),
    }));
  });
}

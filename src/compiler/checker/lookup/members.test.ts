import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../binder/bind.test-kit.ts';
import { idOf } from '../../program/program.test-kit.ts';
import { checkedApart } from '../check.test-kit.ts';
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
});

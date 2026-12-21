/**
 * The `__context` binding gives every function and lambda (implicit-parameters.ts `contextEntity`):
 * what it binds bare, by which name, holding no text, and that a body's names reach it.
 */

import { describe, expect, it } from 'vitest';
import { idOf, moduleAt } from '../../program/program.test-kit.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import { entityOfName, preludeProgramOf } from '../bind.test-kit.ts';
import { contextEntity } from './implicit-parameters.ts';

const module = 'main.test.ista';

/** The holder of the first function `text` declares, and the program binding it. */
function holderOf(text: string) {
  const program = preludeProgramOf({ [module]: text });
  const [declaration] = moduleAt(program, module).tree.root.items;
  if (declaration?.kind !== 'FunctionDeclaration') {
    throw new Error('A function is declared first.');
  }
  return { program, holder: contextEntity(idOf(module), declaration as FunctionDeclaration) };
}

/** The names the holder's pattern binds bare. */
function boundNames(holder: ReturnType<typeof contextEntity>): readonly string[] {
  return (holder.owner.pattern?.fields ?? []).map((field) =>
    field.kind === 'BindFieldPattern' ? field.field.text : field.kind,
  );
}

describe('a function context', () => {
  it('binds __caller in each function of a module, read or not, holding no text', () => {
    const { holder } = holderOf('fn f(a: Int) -> Int: a');
    expect(holder.name.text).toBe('__context');
    expect(boundNames(holder)).toEqual(['__caller']);
    expect(holder.owner.span.from).toBe(holder.owner.span.to);
  });

  it('binds a clause braces names bare, beside __caller', () => {
    const { holder } = holderOf('fn f() using{g: Int} -> Caller?:\n  g\n  __caller');
    expect(boundNames(holder)).toEqual(['g', '__caller']);
  });

  it('binds a clause by its as name alone, beside __caller', () => {
    const { holder } = holderOf('fn f() using{g: Int} as c -> Int: c.g');
    expect(holder.name.text).toBe('c');
    expect(boundNames(holder)).toEqual(['__caller']);
  });

  it('is what the body names its fields and its as name through', () => {
    const { program, holder } = holderOf('fn f() using{g: Int} as c -> Int: c.g');
    expect(entityOfName(program, module, 'c', 1)).toBe(holder);
    const bare = holderOf('fn f() using{g: Int} -> Int: g');
    const field = entityOfName(bare.program, module, 'g', 1);
    expect(field?.kind === 'variable' && field.owner).toBe(bare.holder.owner);
  });
});

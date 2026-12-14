import { describe, expect, it } from 'vitest';
import { demandsOf, none } from './copies.test-kit.ts';

// A `let` a closure captures lives in a cell, its storage (proposal 25B, rule 2): what holds the
// closure holds the variable, never a second holder of the variable's value.

const declarations = `shared struct Keep { f: fn() }
`;

/** The demands of `body`, a `fn f() -> Int`'s, below the declarations. */
function demandsIn(body: string) {
  return demandsOf(`${declarations}fn f() -> Int:\n${body.replaceAll(/^/gmu, '  ')}\n`);
}

describe('a captured variable', () => {
  it('has no second holder in a handle holding a closure that captured it', () => {
    expect(
      demandsIn(
        'let xs = [1]\nconst k = new Keep{f: fn(): print(xs.length())}\nxs.push(3)\nk->f()\nxs.length()',
      ),
    ).toEqual(none);
  });

  it('has no second holder in a deferred cleanup that captured it', () => {
    expect(
      demandsIn(
        'let xs = [1]\nconst cleanup = onExit(fn(): print(xs.length()))\nxs.push(3)\nxs.length()',
      ),
    ).toEqual(none);
  });
});

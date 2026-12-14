import { describe, expect, it } from 'vitest';
import { codes, demandsOf, none } from './copies.test-kit.ts';

// A `let` a closure captures lives in a cell, its storage (proposal 25B, rule 2): what holds the
// closure holds the variable, never a second holder of the variable's value; a closure writing it
// writes it in place wherever it runs, past a value read out of it before.

const declarations = `shared struct Keep { f: fn() }
fn callIt(f: fn()): f()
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

describe('a closure writing a captured variable', () => {
  const atXs = { codes: [codes.extra], spanTexts: ['xs'] };

  it('opens it where it is called, past a value read out of it before', () => {
    expect(
      demandsIn(
        'let xs = [1]\nconst write = fn(): xs.push(2)\nconst kept = xs\nwrite()\nkept.length()',
      ),
    ).toEqual(atXs);
  });

  it('opens it where a callee runs it, or code nobody sees, or a disposal', () => {
    expect(
      demandsIn('let xs = [1]\nconst kept = xs\ncallIt(fn(): xs.push(2))\nkept.length()'),
    ).toEqual(atXs);
    expect(
      demandsIn(
        'let xs = [1]\nconst k = new Keep{f: fn(): xs.push(2)}\nconst kept = xs\nconst g = k->f\ng()\nkept.length()',
      ),
    ).toEqual(atXs);
    expect(
      demandsIn(
        'let xs = [1]\nconst kept = {\n  const cleanup = onExit(fn(): xs.push(2))\n  xs\n}\nkept.length() + xs.length()',
      ),
    ).toEqual(atXs);
  });

  it('opens nothing where it only reads, the value was cloned, or all let go together', () => {
    expect(
      demandsIn('let xs = [1]\nconst kept = xs\ncallIt(fn(): print(xs.length()))\nkept.length()'),
    ).toEqual(none);
    expect(
      demandsIn('let xs = [1]\nconst kept = clone(xs)\ncallIt(fn(): xs.push(2))\nkept.length()'),
    ).toEqual(none);
    expect(
      demandsIn(
        'let xs = [1]\nconst kept = xs\nconst cleanup = onExit(fn(): xs.push(2))\nkept.length()',
      ),
    ).toEqual(none);
  });
});

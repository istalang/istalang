/**
 * A function input a body calls is only called by that call: storage its code may change between
 * the body's steps comes to hold no function value for being called. Held there by types, a
 * closure writing its captured function's result into a captured `let` made its maker a function
 * keeping its own function parameter (a false 5182).
 */

import { describe, expect, it } from 'vitest';
import { copiesOf } from '../../../copies.test-kit.ts';

const main = `fn runs(draw: fn() -> Unit): draw()
fn throughCallback<T>(children: fn() -> T) -> T:
  let out: T? = none
  runs { out = children() }
  out ?? panic('x')
fn throughClosure<T>(children: fn() -> T) -> T:
  let out: T? = none
  const run = fn(): { out = children() }
  run()
  out ?? panic('x')
`;

describe("a captured function's result written into a captured variable", () => {
  it.each(['throughCallback', 'throughClosure'])('keeps the function nowhere, in %s', (name) => {
    expect(copiesOf(main, name)).not.toContain('keeps children in children');
  });
});

/**
 * A function named as a value is a compile-time value as a capture-free lambda is (§5.1, §6.4):
 * in a constant and in an annotation, converted to a function type it fits as at run time, and the
 * same closure a body makes of it, so `==` holds between the two.
 */

import { expect, it } from 'vitest';
import { programGives } from '../../../../../test/main-runs.test-kit.ts';
import { reportedNothing } from '../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { reported } from '../../check.test-kit.ts';

it('computes named functions in constants and annotations, equal to those a body names', async () => {
  const main = `struct Wire { run: fn(Int) -> Int }
struct Tag { f: fn(Int) -> Int }
fn inc(n: Int) -> Int: n + 1
fn twice<T>(f: fn(T) -> T, x: T) -> T: f(f(x))
fn Wire.zero(n: Int) -> Int: 0 * n
const direct = inc
const wired = Wire{run: inc}
const statics = Wire{run: Wire.zero}
const generic: fn(fn(Int) -> Int, Int) -> Int = twice<Int>
@Tag{f: inc}
fn tagged(): ()
live async fn main() -> Bool:
  const calls = direct(1) == 2 and wired.run(2) == 3 and statics.run(5) == 0
  const generics = generic(inc, 1) == 3
  calls and generics and wired.run == inc and direct == wired.run and wired.run != statics.run`;
  expect(reported(main)).toEqual(reportedNothing);
  expect(await programGives(main)).toBe(true);
});

it('computes a variant as its enum function', async () => {
  const main = `enum Shape { Circle(r: Int), Square(side: Int) }
const make: fn(Int) -> Shape = Shape.Circle
live async fn main() -> Bool:
  match make(3):
    case Circle(r): r == 3
    case _: false`;
  expect(await programGives(main)).toBe(true);
});

it('converts a constant function to the function type it is expected as', async () => {
  const main = `struct Wire { run: live async fn(Int) -> Int }
live async fn later(n: Int) -> Int: n
fn inc(n: Int) -> Int: n + 1
const plain: live async fn(Int) -> Int = fn(n): n
const named = Wire{run: inc}
const wider: fn(Int) -> Int? = inc
live async fn main() -> Bool:
  await plain(4) == 4 and await named.run(1) == 2 and wider(1) == 2`;
  expect(reported(main)).toEqual(reportedNothing);
  expect(await programGives(main)).toBe(true);
});

it('computes a plain witness of an async requirement a default names, converted to its type', async () => {
  const main = `trait Loads { live async fn Self.load(id: Int) -> Self }
struct Home { n: Int }
live fn Home.load(id: Int) -> Home: Home{n: id}
struct Page<P: Loads> { load: live async fn(Int) -> P = P.load }
const app = Page<Home>{}
live async fn main() -> Bool:
  const local = Page<Home>{}
  (await app.load(3)).n == 3 and (await local.load(3)).n == 3`;
  expect(reported(main)).toEqual(reportedNothing);
  expect(await programGives(main)).toBe(true);
});

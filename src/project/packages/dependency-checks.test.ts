/**
 * What a check of a package reports in its dependencies (§13.1): the code its own modules use, at
 * any depth, and nothing else. A check lowers nothing, so each way a build finds code to run is
 * held to the build's own answer: whatever a build refuses, a check reports.
 */

import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileProgram, diagnose } from '../../compiler/compile.ts';
import type { ProgramDiagnostics } from '../../compiler/module-diagnostics.ts';
import { isError } from '../../foundation/diagnostics/diagnostic.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { testSideRunner } from '../../runtime/host/side-program.test-kit.ts';
import { loadProject } from '../project.ts';
import { app, d, forms, project } from './packages.test-kit.ts';

const errorsIn = (diagnostics: ProgramDiagnostics) =>
  [...diagnostics].flatMap(([id, { diagnostics: each }]) =>
    each.filter(isError).map(({ code, span }) => `${id} ${span.start} ${code}`),
  );

/** The errors a check, and a build of the start `main`, report of `main` using a dependency's `api`. */
function reported(api: string, main: string) {
  const root = project(app(main), [
    { ...d, links: [], files: { 'api.ista': api } },
    forms('/lib/forms', '1.7.0', 'b'),
  ]);
  const load = () => loadProject(root, [join(root, 'main.ista')], { sideRunner: testSideRunner });
  const { program, named } = load();
  const [entry] = named;
  const built = compileProgram(program, entry ?? unreachable('main.ista loads.'), {
    starts: ['main'],
  });
  return { checked: errorsIn(diagnose(load().program)), built: errorsIn(built.diagnostics) };
}

const calling = "from '/lib/d/api' import used\nlive async fn main() -> Int: used(1)\n";
const bad = 'fn bad(x: Int) -> Int: "no"\n';
const box = 'struct Box { n: Int }\nfn toString(self: Box) -> String: 1\n';
const disposed =
  "from '/std/prelude' import Disposable\nshared struct Handle { n: Int }\nfn dispose(self: Handle) -> void:\n  const _ = bad(1)\n";

const area = 'trait Area:\n  fn area(self: Self) -> Int\nfn show(s: any Area) -> Int: s.area()\n';

describe("a check of a dependency's code", () => {
  it("leaves a mistake the program never uses to the dependency's own check", () => {
    const unused = `${bad}struct Unused { value: Missing }\n`;
    expect(reported(`fn used(x: Int) -> Int: x\n${unused}`, calling)).toEqual({
      checked: [],
      built: [],
    });
  });

  it.each([
    ['a function called', 'fn used(x: Int) -> Int: "no"\n'],
    ['one that function calls', `${bad}fn used(x: Int) -> Int: bad(x)\n`],
    [
      'a witness a call chooses',
      `${box}fn shown<T: Stringable>(x: T) -> String: x.toString()\nfn used(x: Int) -> Int:\n  const _ = shown(Box{n: x})\n  x\n`,
    ],
    [
      'a witness a conversion to any chooses',
      `${box}fn used(x: Int) -> Int:\n  const s: any Stringable = Box{n: x}\n  s.toString().length()\n`,
    ],
    ['a constant', 'const held: Int = "no"\nfn used(x: Int) -> Int: held\n'],
    ['a function a constant holds', `${bad}const held = bad\nfn used(x: Int) -> Int: held(x)\n`],
    [
      'what a lambda a constant holds calls',
      `${bad}const held = fn(x: Int): bad(x)\nfn used(x: Int) -> Int: held(x)\n`,
    ],
    ['a type', 'struct Box { n: Int = "no" }\nfn used(x: Int) -> Int: Box{n: x}.n\n'],
    ['a disposal', `${bad}${disposed}fn used(x: Int) -> Int:\n  const _h = Handle{n: x}\n  x\n`],
    [
      'a witness over a primitive',
      `${area}fn area(self: Int) -> Int: "no"\nfn used(x: Int) -> Int: show(x)\n`,
    ],
    [
      'a witness over a type of the std',
      `${area}fn area(self: Array<Int>) -> Int: "no"\nfn used(x: Int) -> Int: show([x])\n`,
    ],
    [
      'a rule over a whole item',
      'fn keep(f: fn() -> Int) -> fn() -> Int: f\nfn used(x: Int) -> Int: keep(fn(): x)()\n',
    ],
  ])('reports a mistake a build of it meets, in %s', (_, api) => {
    const { checked, built } = reported(api, calling);
    expect(built).not.toEqual([]);
    expect(checked).toEqual(expect.arrayContaining(built));
  });

  it.each([
    [
      "a constant of the program's own",
      "from '/lib/d/api' import bad\nconst table = [bad]\nlive async fn main() -> Int: table[0]!(1)\n",
    ],
    [
      'a namespace',
      "from '/lib/d/api' import * as api\nlive async fn main() -> Int: [1].map(api.bad).length()\n",
    ],
    [
      'a static function a constant holds',
      "from '/lib/d/api' import Point\nconst held = Point.bad\nlive async fn main() -> Int: held(1)\n",
    ],
    [
      'a method a constant’s lambda calls',
      "from '/lib/d/api' import Point\nconst held = fn(x: Int): Point{n: x}.twice()\nlive async fn main() -> Int: held(1)\n",
    ],
  ])('reports one a build meets through %s', (_, main) => {
    const point =
      'struct Point { n: Int }\nfn Point.bad(x: Int) -> Int: "no"\nfn twice(self: Point) -> Int: "no"\n';
    const { checked, built } = reported(`${bad}${point}`, main);
    expect(built).not.toEqual([]);
    expect(checked).toEqual(expect.arrayContaining(built));
  });

  it('reports a module that does not parse, whatever is used of it', () => {
    const { checked, built } = reported('fn used(x: Int) -> Int: x\nfn (\n', calling);
    expect(built).not.toEqual([]);
    expect(checked).toEqual(built);
  });
});

/**
 * Rule 4 as a user meets it, through `ista` on real projects: an import, a re-export and an
 * argument-dependent call reach one declaration, a project's own `math` leaves the std alone, and
 * a clash with a home module's function is reported at its declaration.
 */
import { describe, expect, it } from 'vitest';
import { programRunning } from '../../../test/main-runs.test-kit.ts';
import { tempProject as project } from '../../project/project.test-kit.ts';
import { ista } from '../cli.test-kit.ts';

const oneError = /1 error, 0 warnings\.\n$/u;

/** A program whose `_main` gives `body`'s array, written as at a module's top level. */
const entry = (body: string) => `${programRunning('Array<Int>', body)}\n`;

describe('home modules through the CLI', () => {
  it('runs one declaration reached by import, re-export, namespace and call, through a project math', async () => {
    const root = project({
      'main.ista': `import * as strings from '/std/strings'
import Text from '/pkg/facade'
import length from '/pkg/facade'
import trim from '/std/strings'
${entry(`const t: Text = "  hi "
let sized = ["a", "bb"].map(length)
sized.push(t.trim().length())
sized.push(trim(t).length())
sized.push(strings.trim(t).length())
sized.push(sqrt(16).toString().length() + (7).abs())
sized.push("a{}b{1}".format("x", "y").length())
sized`)}`,
      'facade.ista':
        "export String as Text from '/std/strings'\nexport length from '/std/strings'\n",
      'math.ista': 'fn sqrt(x: Float) -> Float: 0.0\nfn projectOnly() -> Int: 1\n',
    });
    expect(await ista(root, 'run', 'main.ista')).toEqual({
      code: 0,
      out: '[1,2,2,2,2,10,4]\n',
      err: '',
    });
  });

  it('calls std math from a project that also declares math, reaching its own only by its path', async () => {
    const files = { 'math.ista': 'fn projectOnly() -> Int: 1\n' };
    const std = await ista(
      project({ ...files, 'main.ista': "import projectOnly from '/std/math'\n" }),
      'check',
      'main.ista',
    );
    expect(std.code).toBe(1);
    expect(std.out).toContain('projectOnly');
    const calls = '\nfn f() -> Int: projectOnly() + (3).abs()\n';
    const checked = await Promise.all(
      ["import projectOnly from './math'", "import projectOnly from '/pkg/math'"].map((line) =>
        ista(project({ ...files, 'main.ista': `${line}${calls}` }), 'check', 'main.ista'),
      ),
    );
    expect(checked).toEqual([0, 1].map(() => ({ code: 0, out: '', err: '' })));
  });

  it('reports a function clashing with a home module at its declaration, with no call needed', async () => {
    const root = project({
      'main.ista': 'fn trim(self: String) -> String: self\n',
    });
    const run = await ista(root, 'check', 'main.ista');
    expect(run.code).toBe(1);
    expect(run.out).toContain('main.ista:1:4: error 5105: ');
    expect(run.out).toMatch(oneError);
  });

  it("still resolves the prelude's private helpers a desugared form calls, whatever the program imports", async () => {
    const root = project({
      'main.ista': `${entry('[for i in 0..=3: i]')}\nfn g() -> Bool: 2 in 0..=3\n`,
      'math.ista': 'fn projectOnly() -> Int: 1\n',
    });
    expect(await ista(root, 'run', 'main.ista')).toEqual({ code: 0, out: '[0,1,2,3]\n', err: '' });
  });
});

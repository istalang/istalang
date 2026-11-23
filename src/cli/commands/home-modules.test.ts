/**
 * Rule 4 as a user meets it, through `ista` on real projects: an import, a re-export and an
 * argument-dependent call reach one declaration, a project's own `math` leaves the std alone, and
 * a clash with a home module's function is reported at its declaration.
 */
import { describe, expect, it } from 'vitest';
import { tempProject as project } from '../../project/project.test-kit.ts';
import { ista } from '../cli.test-kit.ts';

const oneError = /1 error, 0 warnings\.\n$/u;

const entry = (body: string) =>
  `import * as runtime from 'runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main() -> Array<Int>:\n${body}\n`;

describe('home modules through the CLI', () => {
  it('runs one declaration reached by import, re-export, namespace and call, through a project math', async () => {
    const root = project({
      'main.ista': `import * as strings from 'strings'
import Text from 'facade'
import length from 'facade'
import trim from 'strings'
${entry(`  const t: Text = "  hi "
  let sized = ["a", "bb"].map(length)
  sized.push(t.trim().length())
  sized.push(trim(t).length())
  sized.push(strings.trim(t).length())
  sized.push(sqrt(16).toString().length() + (7).abs())
  sized.push("a{}b{1}".format("x", "y").length())
  sized`)}`,
      'facade.ista': "export String as Text from 'strings'\nexport length from 'strings'\n",
      'math.ista': 'fn sqrt(x: Float) -> Float: 0.0\nfn projectOnly() -> Int: 1\n',
    });
    expect(await ista(root, 'run', 'main.ista')).toEqual({
      code: 0,
      out: '[1,2,2,2,2,10,4]\n',
      err: '',
    });
  });

  it('calls std math from a project that also declares math, until a bare import is ambiguous', async () => {
    const files = { 'math.ista': 'fn projectOnly() -> Int: 1\n' };
    const bare = await ista(
      project({ ...files, 'main.ista': "import projectOnly from 'math'\n" }),
      'check',
      'main.ista',
    );
    expect(bare.code).toBe(1);
    expect(bare.out).toContain("main.ista:1:25: error 3001: 'math' names more than one module");
    const relative = project({
      ...files,
      'main.ista': "import projectOnly from './math'\nfn f() -> Int: projectOnly() + (3).abs()\n",
    });
    expect(await ista(relative, 'check', 'main.ista')).toEqual({ code: 0, out: '', err: '' });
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
      'main.ista': `${entry('  [for i in 0..=3: i]')}\nfn g() -> Bool: 2 in 0..=3\n`,
      'math.ista': 'fn projectOnly() -> Int: 1\n',
    });
    expect(await ista(root, 'run', 'main.ista')).toEqual({ code: 0, out: '[0,1,2,3]\n', err: '' });
  });
});

/**
 * What a start may call (calls.ts), measured on the optimized Definition a build compiles, with no
 * CLI between: a host extern is in a start's calls when some run of it can execute it, whichever
 * way the path to it goes (a value stored by another start, a constant, a disposal, a dictionary, a
 * native running its argument), and a function a start only names is in none of them.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../compiler/binder/bind.test-kit.ts';
import { compileProgram } from '../../../compiler/compile.ts';
import { idOf } from '../../../compiler/program/program.test-kit.ts';
import { calledFromStarts } from './calls.ts';

/** The host externs, by key, each of `starts` of `source` may call. */
function callsOf(source: string, ...starts: string[]): Record<string, string[]> {
  const compilation = compileProgram(stdProgramOf({ main: source }), idOf('main'), starts);
  if (compilation.kind !== 'compiled') {
    throw new Error(`main doesn't compile: ${compilation.kind}`);
  }
  const { definition } = compilation;
  return Object.fromEntries(
    definition.starts.map(({ key }) => [
      key,
      [...calledFromStarts(definition, [key])]
        .flatMap((index) => {
          const entry = definition.functions[index];
          return entry?.kind === 'extern' && entry.host !== undefined ? [entry.key] : [];
        })
        .sort(),
    ]),
  );
}

const record = '/pkg/main.record(Int)';

const header = `import * as runtime from '/std/runtime'

extern fn record(x: Int) -> Int
`;

describe('what a start may call', () => {
  it('counts a function value a constant holds, called by a start that never names it', () => {
    const calls = callsOf(
      `${header}
fn submit(x: Int) -> Int: record(x)
const handler: fn(Int) -> Int = submit
ista fn fire(x: Int) -> Int: handler(x)
ista fn quiet(x: Int) -> Int: x
`,
      'fire',
      'quiet',
    );
    expect(calls).toEqual({ '/pkg/main.fire(Int)': [record], '/pkg/main.quiet(Int)': [] });
  });

  it('counts a lambda a start makes and calls', () => {
    const calls = callsOf(
      `${header}
ista fn go(x: Int) -> Int: (fn(y: Int) -> Int: record(y))(x)
`,
      'go',
    );
    expect(calls).toEqual({ '/pkg/main.go(Int)': [record] });
  });

  it('counts what a function passed to a std helper runs', () => {
    const calls = callsOf(
      `${header}
ista fn go(xs: Array<Int>) -> Array<Int>: xs.map(fn(x: Int) -> Int: record(x))
`,
      'go',
    );
    expect(calls).toEqual({ '/pkg/main.go(/std/prelude.Array<Int>)': [record] });
  });

  it('counts what a type runs as it is disposed', () => {
    const calls = callsOf(
      `${header}
shared struct Resource { id: Int }
fn dispose(self: Resource):
  _ = record(self->id)
ista fn go() -> Int:
  const r = new Resource{id: 1}
  r->id
`,
      'go',
    );
    expect(calls).toEqual({ '/pkg/main.go()': [record] });
  });

  it('counts what a context constant runs to initialize', () => {
    const calls = callsOf(
      `${header}
ista const counter = new Shared<Int>{value: record(1)}
ista fn read() -> Int: counter->value
ista fn other() -> Int: 1
`,
      'read',
      'other',
    );
    expect(calls['/pkg/main.read()']).toEqual([record]);
  });

  it('counts what a trait method of a generic runs, through its dictionary', () => {
    const calls = callsOf(
      `${header}
trait Act { fn act(self: Self) -> Int }

struct Loud { n: Int }
fn act(self: Loud) -> Int: record(self.n)

fn drive<T: Act>(t: T) -> Int: t.act()
ista fn go() -> Int: drive(Loud{n: 1})
`,
      'go',
    );
    expect(calls).toEqual({ '/pkg/main.go()': [record] });
  });

  it('counts what a spawned function runs, which only a native calls', () => {
    const calls = callsOf(
      `${header}
ista fn go() -> Int:
  spawn(async fn() -> Int: record(1))
  1
`,
      'go',
    );
    expect(calls).toEqual({ '/pkg/main.go()': [record] });
  });

  it('leaves out a function a start only names, however many it names', () => {
    const calls = callsOf(
      `${header}
fn one(x: Int) -> Int: record(x)
fn two(x: Int) -> Int: x
ista fn view() -> String?: runtime.keyOf(one)
ista fn both() -> String?: runtime.keyOf(two) ?? runtime.keyOf(one)
`,
      'view',
      'both',
    );
    expect(Object.values(calls)).toEqual([[], []]);
  });

  it("counts a captured value's disposal, where a start lets go of the function holding it", () => {
    const calls = callsOf(
      `${header}
shared struct Res { n: Int }
fn dispose(self: Res):
  _ = record(self->n)

fn pure(x: Int) -> Int: x
ista const handler = new Shared<fn(Int) -> Int>{value: pure}
ista fn register():
  const r = new Res{n: 1}
  handler->value = fn(x: Int) -> Int: x + r->n
ista fn clear(): handler->value = pure
`,
      'register',
      'clear',
    );
    expect(calls).toMatchObject({ '/pkg/main.clear()': [record] });
  });

  it.each([
    {
      holder: 'a struct field',
      declaration: 'struct Box { f: fn(Int) -> Int }',
      type: 'Box',
      empty: 'Box{f: pure}',
      full: 'Box{f: fn(x: Int) -> Int: x + r->n}',
    },
    {
      holder: 'an optional',
      declaration: '',
      type: 'Optional<fn(Int) -> Int>',
      empty: 'none',
      full: 'fn(x: Int) -> Int: x + r->n',
    },
    {
      holder: 'an array',
      declaration: '',
      type: 'Array<fn(Int) -> Int>',
      empty: '[]',
      full: '[fn(x: Int) -> Int: x + r->n]',
    },
    {
      holder: 'a recursive struct',
      declaration: 'struct Node { f: fn(Int) -> Int, next: Node? }',
      type: 'Node',
      empty: 'Node{f: pure, next: none}',
      full: 'Node{f: pure, next: Node{f: fn(x: Int) -> Int: x + r->n, next: none}}',
    },
  ])(
    'counts a disposer of what $holder holds, as a start lets it go',
    ({ declaration, type, empty, full }) => {
      const calls = callsOf(
        `${header}
shared struct Res { n: Int }
fn dispose(self: Res):
  _ = record(self->n)

fn pure(x: Int) -> Int: x
${declaration}
ista const handler = new Shared<${type}>{value: ${empty}}
ista fn register():
  const r = new Res{n: 1}
  handler->value = ${full}
ista fn clear(): handler->value = ${empty}
`,
        'register',
        'clear',
      );
      expect(calls).toMatchObject({ '/pkg/main.clear()': [record] });
    },
  );
});

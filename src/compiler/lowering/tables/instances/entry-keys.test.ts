import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { type Checker, checkProgram } from '../../../checker/check.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';
import { programModule } from '../../../program/modules.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { declaredFunctions } from '../../../syntax/declarations/functions.ts';
import { entryKeysOf } from './entry-keys.ts';

const overloadedStatics = `
struct Box { n: Int }

fn Box.build(n: Int) -> String: "one"

fn Box.build(s: String) -> String: "text"

fn Box.make() -> Box: Box{n: 0}

fn at(n: Int) -> Int: n

live async fn main() -> String: Box.build(1) + Box.build("s")
`;

const positioned = /\/\d+$/u;
const first = /\/0$/u;
const second = /\/1$/u;
const outsideItsSet = /outside its own overload set/u;
const keyedAlike = /keyed alike/u;

/** The checker of a program whose `main` is `text`, and `main`'s functions in source order. */
function checkedMain(text: string) {
  const program = stdProgramOf({ main: text });
  const checker = checkProgram(program);
  const functions = declaredFunctions(programModule(program, idOf('main')).tree.root);
  return { checker, functions };
}

function keysOf(text: string): readonly string[] {
  const { checker, functions } = checkedMain(text);
  const keys = entryKeysOf(checker);
  return functions.map((declaration) => keys.declaration(declaration));
}

describe('entry keys of declarations', () => {
  it('tell static overloads apart by their place in their own set', () => {
    const [int, text, make] = keysOf(overloadedStatics);
    expect(int).not.toBe(text);
    expect([int, text]).toEqual([expect.stringMatching(first), expect.stringMatching(second)]);
    expect(make).not.toMatch(positioned);
  });

  it('key a function named as a prelude function as if the prelude had none', () => {
    const [, , , at] = keysOf(overloadedStatics);
    expect(at).not.toMatch(positioned);
  });

  it('give two static overloads two started functions', () => {
    const starts = compiledEncoded(overloadedStatics).definition.starts.filter(({ key }) =>
      key.includes('Box.build('),
    );
    expect(starts).toHaveLength(2);
    expect(new Set(starts.map((start) => start.function)).size).toBe(2);
  });

  it('tell a static apart from a function sharing its qualified name in another module', () => {
    const program = stdProgramOf({
      main: "import * as other from '/pkg/main.Approval'\nstruct Approval { n: Int }\nfn Approval.render() -> Int: 1",
      'main.Approval': 'fn render() -> Int: 2',
    });
    const keys = entryKeysOf(checkProgram(program));
    const [[own] = [], [elsewhere] = []] = ['main', 'main.Approval'].map((key) =>
      declaredFunctions(programModule(program, idOf(key)).tree.root),
    );
    expect(own && keys.declaration(own)).not.toBe(elsewhere && keys.declaration(elsewhere));
  });

  it('refuse a declaration outside its own overload set', () => {
    const { checker, functions } = checkedMain(overloadedStatics);
    const [declaration] = functions;
    const keys = entryKeysOf(withOverloads(checker, () => []));
    expect(declaration && (() => keys.declaration(declaration))).toThrow(outsideItsSet);
  });

  it('refuse two declarations spelling one key', () => {
    const { checker, functions } = checkedMain(overloadedStatics);
    const [int, text] = functions;
    const keys = entryKeysOf(withOverloads(checker, (declaration) => [declaration]));
    expect(int && keys.declaration(int)).toBeTypeOf('string');
    expect(text && (() => keys.declaration(text))).toThrow(keyedAlike);
  });
});

/** `checker` answering `overloadsOf` with `overloadsOf`, as a broken checker might. */
function withOverloads(checker: Checker, overloadsOf: Checker['overloadsOf']): Checker {
  return new Proxy(checker, {
    get: (target, property) => {
      if (property === 'overloadsOf') {
        return overloadsOf;
      }
      const value: unknown = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

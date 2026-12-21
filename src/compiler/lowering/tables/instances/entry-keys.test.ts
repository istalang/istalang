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

live async fn main() -> String: Box.build(1) + Box.build("s")
`;

const keyedAlike = /keyed alike/u;

/** The checker of a program whose `main` is `text`, and `main`'s functions in source order. */
function checkedMain(text: string) {
  const program = stdProgramOf({ main: text });
  const checker = checkProgram(program);
  const functions = declaredFunctions(programModule(program, idOf('main')).tree.root);
  return { checker, functions };
}

describe('entry keys of declarations', () => {
  it('give two static overloads two started functions', () => {
    const starts = compiledEncoded(overloadedStatics).definition.starts.filter(({ key }) =>
      key.includes('Box.build('),
    );
    expect(starts).toHaveLength(2);
    expect(new Set(starts.map((start) => start.function)).size).toBe(2);
  });

  it('refuse two declarations spelling one key', () => {
    const { checker, functions } = checkedMain(overloadedStatics);
    const [int, text] = functions;
    const keys = entryKeysOf(keyingAlike(checker));
    expect(int && keys.declaration(int)).toBeTypeOf('string');
    expect(text && (() => keys.declaration(text))).toThrow(keyedAlike);
  });
});

/** `checker`, its durable keys spelling every declaration alike, as a broken checker might. */
function keyingAlike(checker: Checker): Checker {
  const keys = overriding(checker.keys, { declaration: () => 'alike' });
  return overriding(checker, { keys });
}

/** `target`, answering each property of `overrides` with it instead. */
function overriding<Target extends object>(target: Target, overrides: Partial<Target>): Target {
  return new Proxy(target, {
    get: (own, property) => {
      if (Object.hasOwn(overrides, property)) {
        return Reflect.get(overrides, property);
      }
      const value: unknown = Reflect.get(own, property);
      return typeof value === 'function' ? value.bind(own) : value;
    },
  });
}

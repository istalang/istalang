/**
 * Unions in the toolchain's own output (docs/proposals/3-union-types.md notes 8, 10, 11):
 * `prelude.Optional<T>` extern keys, hover, completion and canonical formatting. Using unions,
 * their JSON codecs and member type parameters are conformance tests
 * (test/conformance/04-types/02-unions/, test/conformance/08-generics-and-traits/01-generics/).
 */

import { describe, expect, it } from 'vitest';
import { formatText } from '../../src/formatter/format.ts';
import { completionNamesAt, definitionOf, hoverCodeAt } from '../written-types.test-kit.ts';

describe('extern keys, hover, completion, and formatter (notes 8, 10, 11)', () => {
  it('keeps `prelude.Optional<T>` in extern keys for `T?` and `T | None`', () => {
    const def = definitionOf(
      'extern fn poll(id: String | None) -> Int?',
      "import * as runtime from '/std/runtime'\nlive async fn main() -> Int: await runtime.run(runtime.id()) _main()\nista async fn _main() -> Int:",
      '  poll("x") ?? 0',
    );
    const externs = def.functions.flatMap((fn) => (fn.kind === 'extern' ? [fn.key] : []));
    expect(externs).toContain('/pkg/main.poll(/std/prelude.Optional<String>)');
  });

  it('shows union, literal, and None types in hover, offers union completions, and round-trips formatting', () => {
    expect(
      hoverCodeAt(
        'type Status = "draft" | "sent"',
        'fn f(x: Int | String, s: Status):',
        '  const ‸u = x',
        '  _ = (u, s)',
      ),
    ).toEqual(['(variable) u: Int | String']);

    const patternOffered = completionNamesAt(
      'type Status = "draft" | "sent"',
      'struct Email { to: String }',
      'fn f(x: Email | Int?) -> Int:',
      '  match x:',
      '    case ‸',
      '  0',
    );
    expect(patternOffered).toEqual(expect.arrayContaining(['Email', 'Int', 'None']));

    const methodOffered = completionNamesAt(
      'struct Email { to: String }',
      'fn toString(self: Email) -> String: self.to',
      'fn f(x: Int | Email) -> String:',
      '  x.‸',
    );
    expect(methodOffered).toContain('toString');

    const source = [
      'type Status = "draft" | "sent" | -1 | true\n',
      'fn f<S in Status>(s: S, g: (fn(Int) -> Int) | String) -> Int | String:\n',
      '  s\n',
    ].join('');
    const formatted = formatText(source);
    expect(formatted).toBeDefined();
    expect(formatted === undefined ? undefined : formatText(formatted)).toBe(formatted);
  });
});

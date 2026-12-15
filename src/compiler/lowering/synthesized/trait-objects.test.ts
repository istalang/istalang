/**
 * Lowering trait objects (§8.2): an `any` type is an enum closed over the program, one variant
 * per type converted into it, however late lowering reaches the conversion, and its values are
 * data, so they cross a snapshot like any other value. A call on a union through a trait its
 * members meet (§8.2) dispatches over the union's own variants, and a union converted into an `any`
 * type adds its members, not itself. A member meeting another instantiation of the trait, which
 * the trait's variance lets stand for the `any` type's, is called through that one's functions,
 * what each takes and gives converted.
 */

import { describe, expect, it } from 'vitest';
import type { Definition } from '../../../definition/tables/index.ts';
import { stdProgramOf } from '../../binder/bind.test-kit.ts';
import { compiledDefinition } from '../../compile.test-kit.ts';

const named = [
  'trait Named:',
  '  fn name(self: Self) -> String',
  'struct Email { to: String }',
  'struct Sms { number: String }',
  'fn name(self: Email) -> String: self.to',
  'fn name(self: Sms) -> String: self.number',
];

function compiled(lines: readonly string[]): Definition {
  return compiledDefinition(stdProgramOf({ main: [...named, ...lines].join('\n') }), 'main');
}

/** The variants of the enum entry named `name`. */
function variantsOf(definition: Definition, name: string): readonly string[] {
  const entry = definition.types.find((each) => each.kind === 'enum' && each.name === name);
  return entry?.kind === 'enum' ? entry.variants.map((variant) => variant.name) : [];
}

/** How many targets the one `switch` of the code entry named `name` has. */
function switchTargets(definition: Definition, name: string): number | undefined {
  const entry = definition.functions.find((each) => each.name === name);
  const found =
    entry?.kind === 'code' ? entry.instructions.find((each) => each.kind === 'switch') : undefined;
  return found?.kind === 'switch' ? found.targets.length : undefined;
}

describe('lowering trait objects', () => {
  it('gives an any type a variant per type converted into it, and dispatches over every one', () => {
    const definition = compiled([
      'fn late() -> any(Named & Sendable): Sms{number: "1"}',
      "import * as runtime from '/std/runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main():",
      '  const email: any(Named) = Email{to: "a"}',
      '  const sms: any(Named) = late()',
      '  (email.name(), sms.name())',
    ]);
    expect(variantsOf(definition, 'any{/pkg/main.Named<>}')).toEqual([
      '#/pkg/main.Email<>',
      '#/pkg/main.Sms<>',
    ]);
    expect(switchTargets(definition, 'any{/pkg/main.Named<>}.name')).toBe(2);
  });

  it("dispatches a call on a union over the union's members, and converts it member by member", () => {
    const definition = compiled([
      "import * as runtime from '/std/runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main():",
      '  const contact = Sms{number: "1"} as Email | Sms',
      '  const named: any(Named) = contact',
      '  (contact.name(), named.name())',
    ]);
    expect(switchTargets(definition, '|<#/pkg/main.Email<>,#/pkg/main.Sms<>>.name')).toBe(2);
    expect(variantsOf(definition, 'any{/pkg/main.Named<>}')).toEqual([
      '#/pkg/main.Email<>',
      '#/pkg/main.Sms<>',
    ]);
  });
});

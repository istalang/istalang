/** Completion filters the spelling of a private field while all structural positions retain it. */
import { expect, it } from 'vitest';
import { stdProgramOf } from '../../../compiler/binder/bind.test-kit.ts';
import { idOf } from '../../../compiler/program/program.test-kit.ts';
import { completionsAt } from './index.ts';

const lib =
  'struct Box { visible: Int = 1, _hidden: Int = 2 }\nshared struct Ref { visible: Int = 1, _hidden: Int = 2 }\nenum Choose { Some(visible: Int = 1, _hidden: Int = 2) }';
it.each([
  ['fn f(b: Box): b.‸', '_hidden'],
  ['fn f(b: Ref): b->‸', '_hidden'],
  ['fn f() -> Box: Box{‸}', '_hidden'],
  ['fn f() -> Choose: Choose.Some(‸)', '_hidden:'],
  ['fn f(b: Box | Int): b is Box{‸}', '_hidden'],
  ['fn f(r: Ref): (*r)["‸"]', '_hidden'],
  ['fn f() -> keyof(Box)?: "‸"', '_hidden'],
  ['fn f() -> keyof(Box) | Int: "‸"', '_hidden'],
  ['fn f(b: Box): b["‸"]', '_hidden'],
])('filters private field names in %s', (code, affected) => {
  const text = `from '/pkg/lib' import Box, Ref, Choose\n${code}`;
  const offset = text.indexOf('‸');
  const names = (module: string) =>
    completionsAt(
      stdProgramOf({ [module]: text.replace('‸', ''), lib }),
      idOf(module),
      offset,
    ).items.map(({ name }) => name);
  expect(names('main.ista')).not.toContain(affected);
  expect(names('main.test.ista')).toContain(affected);
});

it.each([
  'fn f(b: Box): { const s: { _hidden: Int, visible: Int } = b; s.‸ }',
  'fn f(s: { _hidden: Int, visible: Int }): s.‸',
  'fn f(r: Ref): { const copy = *r; copy.‸ }',
])('offers structural keys in %s', (code) => {
  const text = `from '/pkg/lib' import Box, Ref\n${code}`;
  const program = stdProgramOf({ main: text.replace('‸', ''), lib });
  expect(
    completionsAt(program, idOf('main'), text.indexOf('‸')).items.map((c) => c.name),
  ).toContain('_hidden');
});

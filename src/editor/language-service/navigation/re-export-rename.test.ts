/** Public aliases keep the selected declaration and its spelling apart across re-exports and ADL. */
import { expect, it } from 'vitest';
import { navigable, renamed } from './navigation.test-kit.ts';

it('renames field keys through a re-export of their declaring type', () => {
  const client = (key: string) => `from '/pkg/bridge' import Exposed
from '/pkg/lib' import Box
fn key() -> keyof(Exposed) | keyof(Box): "${key}"
fn read(b: Exposed) -> Int: b["${key}"]
`;
  const { program, named } = navigable({
    main: client('tag'),
    bridge: "from '/pkg/lib' export Box as Exposed\n",
    lib: 'struct Box { tag: Int }\n',
  });
  expect(renamed(program, named('lib', 'tag'), 'label')).toEqual({
    main: client('label'),
    lib: 'struct Box { label: Int }\n',
  });
});

it('renames a forwarded alias independently from the declaration, across star and namespace routes', () => {
  const files = {
    main: "from '/pkg/facade' import * as api\nfn use(): api.count(1)\n",
    facade: "from '/pkg/middle' export *\n",
    middle: "from '/pkg/lib' export tally as count\n",
    lib: 'fn tally(x: Int): x\n',
  };
  const { program, named } = navigable(files);
  expect(renamed(program, named('lib', 'tally'), 'total')).toEqual({
    lib: 'fn total(x: Int): x\n',
    middle: "from '/pkg/lib' export total as count\n",
  });
  expect(renamed(program, named('main', 'count'), 'sum')).toEqual({
    main: "from '/pkg/facade' import * as api\nfn use(): api.sum(1)\n",
    middle: "from '/pkg/lib' export tally as sum\n",
  });
});

it('renames a published method through argument lookup and retains the original function name', () => {
  const { program, named } = navigable({
    main: "from '/pkg/boxes' import Box\nfn total(x: Box): x.count()\n",
    boxes: "from '/pkg/ops' export tally as count\nstruct Box { n: Int }\n",
    ops: "from '/pkg/boxes' import Box\nfn tally(self: Box): self.n\n",
  });
  expect(renamed(program, named('boxes', 'count'), 'amount')).toEqual({
    main: "from '/pkg/boxes' import Box\nfn total(x: Box): x.amount()\n",
    boxes: "from '/pkg/ops' export tally as amount\nstruct Box { n: Int }\n",
  });
});

it('acts on the selected public spelling when two distinct declarations share an alias', () => {
  const files = {
    main: 'from \'/pkg/api\' import * as api\nfn one(): api.pick(1)\nfn two(): api.pick("s")\n',
    api: "from '/pkg/a' export aa as pick\nfrom '/pkg/b' export bb as pick\n",
    a: 'fn aa(x: Int): x\n',
    b: 'fn bb(x: String): x\n',
  };
  const { program, named } = navigable(files);
  expect(renamed(program, named('api', 'pick'), 'number')).toEqual({
    main: 'from \'/pkg/api\' import * as api\nfn one(): api.number(1)\nfn two(): api.pick("s")\n',
    api: "from '/pkg/a' export aa as number\nfrom '/pkg/b' export bb as pick\n",
  });
});

it('refuses to rename a public alias when two field-loop passes use different aliases at one call', () => {
  const { program, named } = navigable({
    main: "from '/pkg/a' import A\nfrom '/pkg/b' import B\nstruct Both { a: A, b: B }\nfn f(x: Both):\n  for K in keyof(Both):\n    _ = x[K].count()\n",
    a: "from '/pkg/ops' export tally as count\nstruct A",
    b: "from '/pkg/ops' export tally as count\nstruct B",
    ops: 'fn tally<T>(self: T) -> Int: 1',
  });
  for (const source of ['a', 'b']) {
    expect(renamed(program, named(source, 'count'), 'amount')).toMatchObject({ kind: 'refused' });
  }
});

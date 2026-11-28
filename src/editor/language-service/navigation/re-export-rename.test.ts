/** Public aliases keep the selected declaration and its spelling apart across re-exports and ADL. */
import { expect, it } from 'vitest';
import { navigable, renamed } from './navigation.test-kit.ts';

it('renames field keys through a re-export of their declaring type', () => {
  const client = (key: string) => `import Exposed from '/pkg/bridge'
import Box from '/pkg/lib'
fn key() -> keyof(Exposed) | keyof(Box): "${key}"
fn read(b: Exposed) -> Int: b["${key}"]
`;
  const { program, named } = navigable({
    main: client('tag'),
    bridge: "export Box as Exposed from '/pkg/lib'\n",
    lib: 'struct Box { tag: Int }\n',
  });
  expect(renamed(program, named('lib', 'tag'), 'label')).toEqual({
    main: client('label'),
    lib: 'struct Box { label: Int }\n',
  });
});

it('renames a forwarded alias independently from the declaration, across star and namespace routes', () => {
  const files = {
    main: "import * as api from '/pkg/facade'\nfn use(): api.count(1)\n",
    facade: "export * from '/pkg/middle'\n",
    middle: "export tally as count from '/pkg/lib'\n",
    lib: 'fn tally(x: Int): x\n',
  };
  const { program, named } = navigable(files);
  expect(renamed(program, named('lib', 'tally'), 'total')).toEqual({
    lib: 'fn total(x: Int): x\n',
    middle: "export total as count from '/pkg/lib'\n",
  });
  expect(renamed(program, named('main', 'count'), 'sum')).toEqual({
    main: "import * as api from '/pkg/facade'\nfn use(): api.sum(1)\n",
    middle: "export tally as sum from '/pkg/lib'\n",
  });
});

it('renames a published method through argument lookup and retains the original function name', () => {
  const { program, named } = navigable({
    main: "import Box from '/pkg/boxes'\nfn total(x: Box): x.count()\n",
    boxes: "export tally as count from '/pkg/ops'\nstruct Box { n: Int }\n",
    ops: "import Box from '/pkg/boxes'\nfn tally(self: Box): self.n\n",
  });
  expect(renamed(program, named('boxes', 'count'), 'amount')).toEqual({
    main: "import Box from '/pkg/boxes'\nfn total(x: Box): x.amount()\n",
    boxes: "export tally as amount from '/pkg/ops'\nstruct Box { n: Int }\n",
  });
});

it('acts on the selected public spelling when two distinct declarations share an alias', () => {
  const files = {
    main: 'import * as api from \'/pkg/api\'\nfn one(): api.pick(1)\nfn two(): api.pick("s")\n',
    api: "export aa as pick from '/pkg/a'\nexport bb as pick from '/pkg/b'\n",
    a: 'fn aa(x: Int): x\n',
    b: 'fn bb(x: String): x\n',
  };
  const { program, named } = navigable(files);
  expect(renamed(program, named('api', 'pick'), 'number')).toEqual({
    main: 'import * as api from \'/pkg/api\'\nfn one(): api.number(1)\nfn two(): api.pick("s")\n',
    api: "export aa as number from '/pkg/a'\nexport bb as pick from '/pkg/b'\n",
  });
});

it('refuses to rename a public alias when two field-loop passes use different aliases at one call', () => {
  const { program, named } = navigable({
    main: "import A from '/pkg/a'\nimport B from '/pkg/b'\nstruct Both { a: A, b: B }\nfn f(x: Both):\n  for K in keyof(Both):\n    _ = x[K].count()\n",
    a: "export tally as count from '/pkg/ops'\nstruct A",
    b: "export tally as count from '/pkg/ops'\nstruct B",
    ops: 'fn tally<T>(self: T) -> Int: 1',
  });
  for (const source of ['a', 'b']) {
    expect(renamed(program, named(source, 'count'), 'amount')).toMatchObject({ kind: 'refused' });
  }
});

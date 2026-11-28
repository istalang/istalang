/** A forwarded name keeps its origin across aliases, diamonds, cycles and graph edits (§13.1). */

import { expect, it } from 'vitest';
import { idOf, programOf } from '../program/program.test-kit.ts';
import { entityOfName, namesIn, preludeProgramOf } from './bind.test-kit.ts';
import { bindProgram } from './bind.ts';

it('links a cycle and a renamed diamond to the original declaration without introducing a local', () => {
  const files = {
    main: "import Token from '/pkg/api'",
    api: "export * from '/pkg/left'\nexport Renamed as Token from '/pkg/right'",
    left: "export * from '/pkg/api'\nexport * from '/pkg/source'",
    right: "export Token as Renamed from '/pkg/source'",
    source: 'struct Token',
  };
  for (const roots of [['main'], ['right', 'left', 'main']]) {
    const program = programOf(files, { roots });
    const bindings = bindProgram(program);
    const origin = bindings.exportsOf(idOf('source')).get('Token');
    expect(origin?.kind).toBe('type');
    expect(bindings.exportsOf(idOf('api')).get('Token')).toBe(origin);
    expect(bindings.topLevelNamed(idOf('main'), 'Token')).toBe(origin);
    expect(bindings.topLevelNamed(idOf('api'), 'Token')).toBeUndefined();
    for (const id of program.modules.keys()) {
      expect(bindings.diagnosticsOf(id)).toEqual([]);
    }
  }
});

it('reports a named cycle with no declaration and a private re-export even from a test module', () => {
  const program = programOf({
    'main.test.ista': "export Lost from '/pkg/cycle'\nexport _secret as Secret from '/pkg/source'",
    cycle: "export Lost from '/pkg/main.test.ista'",
    source: 'struct _secret',
  });
  const bindings = bindProgram(program);
  const id = idOf('main.test.ista');
  expect([...bindings.exportsOf(id)]).toEqual([]);
  expect(
    bindings
      .diagnosticsOf(id)
      .map(({ code }) => code)
      .toSorted((left, right) => left - right),
  ).toEqual([4009, 4010]);
});

it('merges overloads by declaration identity and distinguishes conflicting constants', () => {
  const common = {
    main: "export * from '/pkg/left'\nexport * from '/pkg/right'\nfn label(x: Bool): x",
    left: "export * from '/pkg/origin'\nfn label(x: String): x\nconst value = 1",
    right: "export * from '/pkg/origin'\nconst value = 2",
    origin: 'fn label(x: Int): x',
  };
  const program = programOf(common);
  const bindings = bindProgram(program);
  const exported = bindings.exportsOf(idOf('main'));
  const fn = exported.get('label');
  expect(
    fn?.kind === 'functions' && fn.overloads.map((d) => bindings.declarationModuleOf(d)).toSorted(),
  ).toEqual(['/pkg/left', '/pkg/main', '/pkg/origin']);
  expect(exported.has('value')).toBe(false);
  expect(bindings.diagnosticsOf(idOf('main')).every((d) => d.code === 4023)).toBe(true);
  expect(bindings.diagnosticsOf(idOf('main'))).not.toHaveLength(0);
});

it('diagnoses conflicting non-functions on a cyclic export graph', () => {
  const bindings = bindProgram(
    programOf({
      a: "export * from '/pkg/b'\nconst key = 1",
      b: "export * from '/pkg/a'\nconst key = 2",
    }),
  );
  for (const id of ['a', 'b'].map(idOf)) {
    expect(bindings.exportsOf(id).has('key')).toBe(false);
    expect(bindings.diagnosticsOf(id).map((d) => d.code)).toContain(4023);
  }
});

it('keeps the primitive home of a prelude export when the project also defines math', () => {
  const program = preludeProgramOf({ main: 'fn f(n: Int): n', math: 'const projectOnly = 1' });
  const int = entityOfName(program, 'main', 'Int', 0);
  expect(int && bindProgram(program).moduleOf(int)).toBe(program.roles.math);
});

it('exposes no spelling for a named import refused as ambiguous with a star import', () => {
  const program = programOf({
    main: "import f as value from '/pkg/a'\nimport * from '/pkg/b'\nfn check(): value()",
    a: 'fn f(): 1',
    b: 'fn value(): 2',
  });
  const bindings = bindProgram(program);
  const id = idOf('main');
  const [, use] = namesIn(program, 'main', 'value');
  expect(bindings.diagnosticsOf(id).map((d) => d.code)).toEqual([4022]);
  expect(use && bindings.entityOf(id, use)).toBeUndefined();
  expect(use && bindings.originsOf(id, use)).toEqual([]);
});

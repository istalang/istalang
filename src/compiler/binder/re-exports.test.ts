/** A forwarded name keeps its origin across aliases, diamonds, cycles and graph edits (§13.1). */

import { expect, it } from 'vitest';
import { idOf, programOf } from '../program/program.test-kit.ts';
import { entityOfName, namesIn, preludeProgramOf } from './bind.test-kit.ts';
import { bindProgram } from './bind.ts';

it('links a cycle and a renamed diamond to the original declaration without introducing a local', () => {
  const files = {
    main: "from '/pkg/api' import Token",
    api: "from '/pkg/left' export *\nfrom '/pkg/right' export Renamed as Token",
    left: "from '/pkg/api' export *\nfrom '/pkg/source' export *",
    right: "from '/pkg/source' export Token as Renamed",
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
    'main.test.ista': "from '/pkg/cycle' export Lost\nfrom '/pkg/source' export _secret as Secret",
    cycle: "from '/pkg/main.test.ista' export Lost",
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
    main: "from '/pkg/left' export *\nfrom '/pkg/right' export *\nfn label(x: Bool): x",
    left: "from '/pkg/origin' export *\nfn label(x: String): x\nconst value = 1",
    right: "from '/pkg/origin' export *\nconst value = 2",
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
      a: "from '/pkg/b' export *\nconst key = 1",
      b: "from '/pkg/a' export *\nconst key = 2",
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
    main: "from '/pkg/a' import f as value\nfrom '/pkg/b' import *\nfn check(): value()",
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

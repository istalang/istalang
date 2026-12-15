/**
 * `import *` as the binder records it (§13.1): every export bound under its own name, as if the
 * import listed each, so a body's free name and the module's top-level names find it. What a star
 * import binds and refuses as a program sees it is conformance's
 * (test/conformance/13-modules-and-packages/01-modules/imports/).
 */

import { expect, it } from 'vitest';
import { idOf } from '../program/program.test-kit.ts';
import { declaringName, entityOfName, preludeProgramOf } from './bind.test-kit.ts';
import { bindProgram } from './bind.ts';

const lib = 'fn a(): 1\nfn b(): 2\nstruct Point { x: Int }\nfn _hidden(): 4\n';

it('binds every export under its own name, which a body and the top-level names find', () => {
  const program = preludeProgramOf({
    main: "import * from '/pkg/lib'\nfn f(p: Point) -> Int: a() + b() + p.x",
    lib,
  });
  expect(declaringName(entityOfName(program, 'main', 'a', 0))?.text).toBe('a');
  expect(declaringName(entityOfName(program, 'main', 'Point', 0))?.text).toBe('Point');
  const bindings = bindProgram(program);
  expect(declaringName(bindings.topLevelNamed(idOf('main'), 'b'))?.text).toBe('b');
  expect(bindings.topLevelNames(idOf('main'))).toContain('Point');
  expect(bindings.topLevelNames(idOf('main'))).not.toContain('_hidden');
});

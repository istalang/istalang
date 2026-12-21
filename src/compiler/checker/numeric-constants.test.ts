/**
 * A numeric constant reused by an edited program: the destination program's numeric service decides
 * its value, and an indirect Decimal consumer is updated when the source digits change though the
 * Float value stayed equal. What a constant builds at its destination is a conformance test
 * (test/conformance/03-literals-and-values/04-numbers/).
 */

import { expect, it } from 'vitest';
import { stdEnvironment } from '../../stdlib/stdlib-loader.ts';
import { stdProgramOf } from '../binder/bind.test-kit.ts';
import { idOf, programOf } from '../program/program.test-kit.ts';
import { checkProgram } from './wiring/program/program-checking.ts';

const decimal = "from '/std/decimal' import Decimal\n";

it('reads the destination program’s service on a reused numeric constant', () => {
  const files = { main: `${decimal}const price: Decimal = 1.25` };
  const original = stdProgramOf(files);
  const module = idOf('main');
  expect(checkProgram(original).diagnosticsOf(module)).toEqual([]);
  const options = stdEnvironment();
  const service = {
    ...options.stdLiterals,
    decimalConstant: () => ({ kind: 'outOfRange' as const }),
  };
  const edited = programOf(files, { ...options, previous: original, stdLiterals: service });
  expect(edited.modules.get(module)?.tree).toBe(original.modules.get(module)?.tree);
  expect(
    checkProgram(edited, { previous: original })
      .diagnosticsOf(module)
      .map((d) => d.code),
  ).toEqual([5032]);
});

it('updates reused indirect Decimal consumers when the Float value stayed equal', () => {
  const source = `${decimal}from '/pkg/middle' import alias\nconst amount: Decimal = alias`;
  const files = {
    main: source,
    middle: "from '/pkg/lib' import n\nconst alias = n",
    lib: 'const n = 1.00000000000000001',
  };
  const original = stdProgramOf(files);
  const module = idOf('main');
  const tree = original.modules.get(module)?.tree;
  const amount = tree?.root.items.find((item) => item.kind === 'VariableDeclaration');
  expect(amount).toBeDefined();
  if (amount === undefined) {
    throw new Error('Missing amount');
  }
  const first = checkProgram(original);
  expect(first.constantOf(amount)?.form).toMatchObject({
    kind: 'decimal',
    units: 100000000000000001n,
    scale: 17n,
  });
  const edited = stdProgramOf({ ...files, lib: 'const n = 1.00000000000000002' }, original);
  expect(edited.modules.get(module)?.tree).toBe(tree);
  expect(checkProgram(edited, { previous: original }).constantOf(amount)?.form).toMatchObject({
    kind: 'decimal',
    units: 100000000000000002n,
    scale: 17n,
  });
});

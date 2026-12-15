/**
 * A warning's message follows an edit to the module declaring it alone, through the checker kept
 * across edits. Where `@Warn` warns is a conformance test, in
 * test/conformance/05-declarations/05-annotations/.
 */

import { expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { checkedApart } from '../../check.test-kit.ts';

const overloads = `const advice = "use modern"
@Warn{message: advice}
fn legacy(x: Int) -> Int: x
fn legacy(x: String) -> String: x`;

it('reports the current annotation message after an edit to the provider alone', () => {
  const main = "import legacy from '/pkg/lib'\nfn f() -> Int: legacy(1)";
  let program = stdProgramOf({ main, lib: overloads });
  let checker = checkedApart(program);
  const warnings = () =>
    checker.diagnosticsOf(idOf('main')).map(({ message, severity }) => [severity, message]);
  expect(warnings()).toEqual([['warning', 'use modern']]);
  for (const message of ['new message', '']) {
    const lib = overloads.replace('use modern', message);
    program = stdProgramOf({ main, lib }, program);
    checker = checkedApart(program, { previous: checker });
    expect(warnings()).toEqual([['warning', message || "'legacy' is marked @Warn."]]);
  }
  program = stdProgramOf({ main, lib: overloads.replace('@Warn{message: advice}', '') }, program);
  checker = checkedApart(program, { previous: checker });
  expect(warnings()).toEqual([]);
});

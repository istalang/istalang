/**
 * `runtime.keyOf` (§19.2) on a wiring as a host sees it: functions named across modules and held
 * in a constant's fields keep the key of the function they are, whatever function type they sit
 * in; a function no host may start has none; ista code reads the same keys.
 */

import { expect, it } from 'vitest';
import { programGives, runtimeImport } from '../../../test/main-runs.test-kit.ts';
import { lines } from '../../compiler/parser/parse.test-kit.ts';

it('keys a function named from another module, and one held in a constant of a wider type', async () => {
  const others = {
    forms: lines(
      'fn approve(n: Int) -> Int: n + 1',
      'live async fn later(n: Int) -> Int: n',
      'const top = fn(n: Int) -> Int: n',
      'fn takes(f: fn(Int) -> Int) -> Int: f(1)',
    ),
  };
  const main = lines(
    "import * as forms from '/pkg/forms'",
    runtimeImport,
    'struct Wiring { approve: fn(Int) -> Int?, later: live async fn(Int) -> Int, top: fn(Int) -> Int }',
    'const wired = Wiring{approve: forms.approve, later: forms.later, top: forms.top}',
    'live async fn main() -> Array<String?>:',
    '  [',
    '    String(wired.approve == forms.approve)',
    '    runtime.keyOf(wired.approve), runtime.keyOf(wired.later), runtime.keyOf(wired.top)',
    '    runtime.keyOf(forms.takes)',
    '  ]',
  );
  expect(await programGives(main, others)).toEqual([
    'true',
    '/pkg/forms.approve(Int)',
    '/pkg/forms.later(Int)',
    '/pkg/forms.top(Int)',
    null,
  ]);
});

it('keys a static function, and gives ista code the keys live code has', async () => {
  const main = lines(
    runtimeImport,
    'struct Wire {}',
    'fn Wire.zero(n: Int) -> Int: 0 * n',
    'fn inc(n: Int) -> Int: n + 1',
    'ista async fn keys() -> Array<String?>: [runtime.keyOf(inc), runtime.keyOf(Wire.zero)]',
    'live async fn main() -> Array<String?>:',
    '  const rt = await runtime.Runtime.open(runtime.hostStore())',
    '  match await rt.call("one") keys():',
    '    case Ok(found): found',
    '    case _: []',
  );
  expect(await programGives(main)).toEqual(['/pkg/main.inc(Int)', '/pkg/main.Wire.zero(Int)']);
});

it('keys a static named through a type parameter as the static the instance runs', async () => {
  const main = lines(
    runtimeImport,
    'trait View:',
    '  fn Self.render(props: Self) -> String',
    'struct Approval { who: String }',
    'fn Approval.render(props: Approval) -> String: "hi " + props.who',
    'live fn draw<V: View>(view: V) -> String?: runtime.keyOf(V.render)',
    'live async fn main() -> String?: draw(Approval{who: "a"})',
  );
  expect(await programGives(main)).toEqual('/pkg/main.Approval.render(/pkg/main.Approval)');
});

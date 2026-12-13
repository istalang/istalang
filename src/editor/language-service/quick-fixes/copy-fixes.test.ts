/** Each copy demand's quick fix (proposal 25B, rule 2), applied, removes the demand it answers. */
import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../../compiler/checker/diagnostics/index.ts';
import { diagnoseModule } from '../../../compiler/compile.ts';
import { applyEdits } from '../../../foundation/text/edits.ts';
import { mainProgram } from '../language-service.test-kit.ts';
import { quickFixesAt } from './quick-fixes.ts';

const { extraHolder, uncausedCopy, keptTwice, unneededClone } = checkerDiagnostics;

const prelude = `import Inbox from '/std/inbox'
struct Line { n: Int }
struct Order { id: Int, lines: Array<Line> = [] }
shared struct State { orders: Array<Order> = [] }
shared struct Cart { items: Array<Line> = [] }
ista async fn ship(o: Order) -> Int: 1
`;

function problemsOf(text: string) {
  const { program, module } = mainProgram(text);
  return diagnoseModule(program, module).diagnostics.map(({ code }) => code);
}

/** `text` with every offered fix of the first diagnostic `code` applied, one at a time. */
function fixedBy(text: string, code: number): string[] {
  const { program, module } = mainProgram(text);
  const found = diagnoseModule(program, module).diagnostics.find((d) => d.code === code);
  if (found === undefined) {
    throw new Error(`No ${code} reported.`);
  }
  return quickFixesAt(program, module, found.span).flatMap((fix) =>
    fix.kind === 'edits' ? [applyEdits(text, fix.edits)] : [],
  );
}

describe('the quick fix of a copy demand', () => {
  it.each([
    [
      'a second holder a later write copies',
      extraHolder.code,
      'fn f() -> Int:\n  const xs = [1]\n  let ys = xs\n  ys.push(2)\n  xs.length()\n',
    ],
    [
      'a value kept by a call then opened',
      extraHolder.code,
      'fn f(slot: Slot<Order>, l: Line):\n  let order = Order{id: 1}\n  _ = slot.put(order)\n  order.lines.push(l)\n',
    ],
    [
      'handle state held across a wait',
      extraHolder.code,
      'ista async fn f(state: State):\n  for o in state->orders: _ = await ship(o)\n',
    ],
    [
      'state read handed to a callback that may write it (S24)',
      extraHolder.code,
      'fn each(c: Cart, f: fn(Array<Line>)): f(c->items)\n',
    ],
    [
      'a result an inbox keeps again, opened',
      extraHolder.code,
      'fn f(inbox: Inbox<Order>, l: Line):\n  const ps = inbox.pending()\n  ps[0].lines.push(l)\n',
    ],
    [
      'a value kept twice by one holder',
      keptTwice.code,
      'fn f(o: Order) -> Array<Order>:\n  let batch: Array<Order> = []\n  batch.push(o)\n  batch.push(o)\n  batch\n',
    ],
    [
      'a read of state outliving a disposal at the exit',
      extraHolder.code,
      'shared struct Res { id: Int, log: Shared<Array<String>> }\nfn dispose(self: Res): self->log->value.push("d")\nstruct Box { res: Res }\nfn f() -> Array<String>:\n  const log = new Shared<Array<String>>{value: []}\n  const b = Box{res: new Res{id: 1, log}}\n  log->value\n',
    ],
    [
      'a read of state outliving a disposal a write replacing a part runs',
      extraHolder.code,
      'shared struct Res { id: Int, log: Shared<Array<String>> }\nfn dispose(self: Res): self->log->value.push("d")\nstruct Box { res: Res }\nfn f() -> Int:\n  const log = new Shared<Array<String>>{value: []}\n  let b = Box{res: new Res{id: 1, log}}\n  const seen = log->value\n  b.res = new Res{id: 2, log}\n  seen.length()\n',
    ],
    [
      'a transient read while a recursive call changes it',
      extraHolder.code,
      'fn f(depth: Int) -> (Array<Int>, Int):\n  transient let xs: Array<Int> = [1]\n  if depth == 0:\n    xs.push(2)\n    return ([], 0)\n  (xs, f(depth - 1).1)\n',
    ],
    [
      'a clone counting for nothing',
      unneededClone.code,
      'fn f() -> Array<Int>:\n  const xs = [1]\n  clone(xs)\n',
    ],
  ])('for %s removes the diagnostic', (_name, code, body) => {
    const text = `${prelude}${body}`;
    expect(problemsOf(text)).toContain(code);
    const fixed = fixedBy(text, code);
    expect(fixed).not.toEqual([]);
    for (const next of fixed) {
      expect(problemsOf(next)).not.toContain(code);
    }
  });

  it('is offered for the uncaused copy too, or the demand names what to write', () => {
    // A part either of which may be the argument (`pick`) reports 5231, where the clone is
    // somewhere the caller can't see; an error with no fix is a dead end the editor can't resolve.
    const text = `${prelude}fn pick(xs: Array<Int>, f: Bool) -> (Array<Int>, Array<Int>):\n  if f: (xs, clone(xs)) else: (clone(xs), xs)\nfn g():\n  let (a, b) = pick([1], true)\n  a.push(2)\n  _ = b\n`;
    expect(problemsOf(text)).toContain(uncausedCopy.code);
    expect(fixedBy(text, uncausedCopy.code)).not.toEqual([]);
  });
});

/**
 * The program host-contexts' tests activate (§17.3), shared by its in-process tests and its
 * built-module ones (host-contexts.slow.test.ts), so both run one program: ista starts into a
 * context, externs on both sides of an await, and a delegated live call.
 */

import { runtimeImport } from '../../../../test/main-runs.test-kit.ts';
import { compiledEncoded } from '../../../compiler/compile.test-kit.ts';
import { lines } from '../../../compiler/parser/parse.test-kit.ts';
import type { HostCall, HostExterns } from '../boundary/host-natives.ts';

const source = lines(
  "import * as random from '/std/random'",
  runtimeImport,
  "import * as time from '/std/time'",
  "import Inbox from '/std/inbox'",
  'extern fn note(text: String) -> Int',
  'extern live async fn charge(id: String) -> String',
  'ista const answers = Inbox.create<String>()',
  'ista async fn ask() -> String: await answers.receive()',
  'ista fn deliver(answer: String): answers.send(answer)',
  'ista fn boom() -> Int: panic("no")',
  // Panics unless the host's note says otherwise: a segment a retry with other externs passes.
  'ista fn checked() -> Int:',
  '  const n = note("check")',
  '  if n == 0:',
  '    panic("no")',
  '  n',
  // Extern calls and random draws on both sides of an await: segments of one instance.
  'ista async fn spread() -> String:',
  '  const a = note("a")',
  '  await time.delay(1s)',
  '  const u = random.uuid()',
  '  const b = note("b")',
  '  await time.delay(1s)',
  '  const c = note("c")',
  '  `${a}${b}${c} ${u}`',
  'ista async fn paying() -> String:',
  '  note("before")',
  '  await runtime.delegate charge("o1")',
  'live async fn main(): return',
);
export const compiled = compiledEncoded(source);

export interface Seen {
  text: string;
  effect: string | undefined;
  instance: string;
}

/** Externs recording each call, and the calls they saw. */
export function recording(): { externs: HostExterns; seen: Seen[] } {
  const seen: Seen[] = [];
  const externs: HostExterns = {
    '/pkg/main.note(String)': (text: string, made: HostCall) => {
      seen.push({ text, effect: made.effect, instance: made.instance });
      return 1n;
    },
    '/pkg/main.charge(String)': (id: string) => Promise.resolve(`receipt ${id}`),
  };
  return { externs, seen };
}

export const call = (id: string, start: string, given: readonly unknown[] = [], create = true) => ({
  id,
  start: `/pkg/main.${start}`,
  arguments: given,
  create,
});

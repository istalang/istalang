/**
 * A tool's annotation stands on a constant of any kind (§5.5): a top-level one, a context one and
 * an extern one, whose entries carry its value for tools; an annotation the toolchain reads keeps
 * its own place.
 */

import { expect, it } from 'vitest';
import { runtimeImport } from '../../../../../test/main-runs.test-kit.ts';
import {
  reportedNothing,
  reportedOnce,
} from '../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

const declarations = `${runtimeImport}
struct Title { text: String }
@Title{text: "Approver"}
extern approver: String
@Title{text: "Seen"}
ista const seen = new Shared<Int>{value: 0}
@Title{text: "Limit"}
const limit = 3
ista fn count() -> Int: seen->value + limit + approver.length()
live async fn main() -> Int:
  const rt = await runtime.Runtime.open(runtime.hostStore())
  match await rt.call("one") count():
    case Ok(n): n
    case _: 0`;

it('takes a tool annotation on every kind of constant', () => {
  expect(reported(declarations)).toEqual(reportedNothing);
});

it('carries a constant annotation on the entries an extern and a context constant have', () => {
  const { definition } = compiledEncoded(declarations);
  const titled = (suffix: string) =>
    definition.functions
      .filter((entry) => entry.name.endsWith(suffix))
      .map((entry) => entry.annotations);
  const title = (text: string) => expect.objectContaining({ kind: 'struct', fields: [text] });
  expect(titled('.approver')).toContainEqual([title('Approver')]);
  expect(titled('.seen')).toContainEqual([title('Seen')]);
});

it('keeps an annotation the toolchain reads off a constant', () => {
  expect(reported('import JsonName from "/std/json"\n@JsonName{"n"}\nconst n = 1')).toEqual(
    reportedOnce(checkerDiagnostics.misplacedAnnotation.code, '@JsonName{"n"}'),
  );
});

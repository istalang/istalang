/** A Definition narrowed to a start keeps what the start reaches, holds, and runs it as the whole does. */

import { describe, expect, it } from 'vitest';
import { definitionOf } from '../../../test/main-runs.test-kit.ts';
import { startToEnd, testRuntime } from '../../runtime/runtime.test-kit.ts';
import { encodeDefinition } from '../definition.ts';
import { validationIssues } from '../validation/index.ts';
import { narrowedTo } from './narrowed.test-kit.ts';

// `keeping` is one shared entry whose closure's family the other start alone has the first of.
const whole = definitionOf(`
struct Kept<T> { read: fn() -> T }
fn keeping<T>(value: T) -> Kept<T>: Kept{read: fn(): value}
fn other() -> Bool: keeping(true).read()
live async fn unasked() -> String: \`\${other()} \${keeping(1.5).read()}\`
live async fn main() -> String: \`\${keeping("a").read()} \${keeping(2).read()}\`
`);

describe('narrowedTo', () => {
  const main = whole.purpose.kind === 'program' ? (whole.purpose.main ?? '') : '';
  const narrowed = narrowedTo(whole, [main]);

  it('leaves out what the start never reaches, and holds', () => {
    expect(narrowed.functions.map(({ name }) => name)).not.toContain('/pkg/main.other');
    expect(narrowed.functions.length).toBeLessThan(whole.functions.length);
    expect(narrowed.starts.map(({ key }) => key)).toEqual([main]);
    expect(validationIssues(narrowed)).toEqual([]);
  });

  it('runs the start as the whole does', async () => {
    const ran = await startToEnd(testRuntime(), encodeDefinition(narrowed));
    expect(ran).toEqual(await startToEnd(testRuntime(), encodeDefinition(whole)));
    expect(ran).toMatchObject({ kind: 'finished', outcome: '"a 2"' });
  });
});

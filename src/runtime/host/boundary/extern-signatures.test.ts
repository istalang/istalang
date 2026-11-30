/**
 * One name, one type (§17.2, extern-signatures.ts): a deploy refuses a Definition declaring an extern
 * its host already provides, under the same key, with another type.
 */

import { describe, expect, it } from 'vitest';
import { compiledEncoded } from '../../../compiler/compile.test-kit.ts';
import { lines } from '../../../compiler/parser/parse.test-kit.ts';
import { recordingStore, testRuntime } from '../../runtime.test-kit.ts';

describe('extern signatures across deploys', () => {
  const declaring = (type: string) =>
    compiledEncoded(lines(`extern limit: ${type}`, `live async fn main() -> ${type}: limit`));
  const host = { 'main.limit': () => 1 };

  it('refuse a deploy that declares an extern its host provides with another type', () => {
    const store = recordingStore();
    testRuntime({ store, externs: host }).runtime.deploy(declaring('Int'));
    expect(() =>
      testRuntime({ store, externs: host }).runtime.deploy(declaring('Int')),
    ).not.toThrow();
    expect(() => testRuntime({ store, externs: host }).runtime.deploy(declaring('String'))).toThrow(
      expect.objectContaining({
        reason: 'externChanged',
        message: expect.stringContaining('main.limit: String'),
      }),
    );
  });

  it('store nothing of a Definition whose deploy they refuse', () => {
    const store = recordingStore();
    testRuntime({ store, externs: host }).runtime.deploy(declaring('Int'));
    const refused = declaring('String');
    expect(() => testRuntime({ store, externs: host }).runtime.deploy(refused)).toThrow(
      expect.objectContaining({ reason: 'externChanged' }),
    );
    expect(store.readDefinition(refused.hash)).toBeUndefined();
  });
});

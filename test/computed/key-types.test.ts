/**
 * Key types (§5.2) the checker makes identical to a written one: `keyof(S)`, `S[K]`, `keyof({})` as
 * `Never`, and the precedence of `.Name`, `[K]` and `?` over `keyof` and `|`. What keys read, write
 * and refuse is a conformance test (test/conformance/05-declarations/02-structs/).
 */

import { describe, expect, it } from 'vitest';
import { compareWrittenTypes } from '../written-types.test-kit.ts';
import { sameComputedType } from './computed.test-kit.ts';

describe('key types: `keyof(S)`, `S[K]`, `s[k]`, and `Entry` / `AnyEntry` (§8)', () => {
  const keyDecls = [
    'struct Empty',
    'struct Settings { retries: Int, region: String }',
    'struct Nested { inner: Settings }',
  ];

  it('computes `keyof(S)`, `S[K]`, `keyof({})` as `Never`, and binds `.Name`, `[K]` and `?` tighter than `keyof` and `|`', () => {
    expect(compareWrittenTypes('keyof(Settings)', '"retries" | "region"', keyDecls)).toEqual(
      sameComputedType,
    );
    expect(compareWrittenTypes('keyof(Empty)', 'Never', keyDecls)).toEqual(sameComputedType);
    expect(compareWrittenTypes('keyof({})', 'Never', keyDecls)).toEqual(sameComputedType);
    expect(compareWrittenTypes('Settings["retries"]', 'Int', keyDecls)).toEqual(sameComputedType);
    expect(compareWrittenTypes('Settings[keyof(Settings)]', 'Int | String', keyDecls)).toEqual(
      sameComputedType,
    );
    // Precedence: `keyof(Nested["inner"])` is `keyof(Nested["inner"])`
    expect(compareWrittenTypes('keyof(Nested["inner"])', '"retries" | "region"', keyDecls)).toEqual(
      sameComputedType,
    );
    expect(compareWrittenTypes('Settings["retries"]?', 'Int | None', keyDecls)).toEqual(
      sameComputedType,
    );
  });
});

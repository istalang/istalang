/**
 * A literal's items: an item naming no field of what the literal builds names that type, the one
 * written, else the struct an untyped `struct{…}` is built as, else a struct.
 */

import { describe, expect, it } from 'vitest';
import { reportedMessages } from '../../../../check.test-kit.ts';

const declared = 'struct Params { name: String }';

function messagesOf(body: string): readonly string[] {
  return reportedMessages(declared, body).messages;
}

describe('an item naming no field', () => {
  it('names the type the literal builds, written or expected', () => {
    const unknown = "Params has no field 'nmae'.";
    expect(messagesOf('fn a() -> Params: Params{name: "x", nmae: "x"}')).toEqual([unknown]);
    expect(messagesOf('fn b() -> Params: struct{name: "x", nmae: "x"}')).toEqual([unknown]);
    expect(
      messagesOf('fn c() -> Params:\n  const p: Params = struct{name: "x", nmae: "x"}\n  p'),
    ).toEqual([unknown]);
  });
});

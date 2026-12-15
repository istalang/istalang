/**
 * Member bounds on associated types (§8.2): what the refusal of a type whose own associated type is
 * no member says. What is met and refused is in the conformance tests
 * (test/conformance/08-generics-and-traits/02-traits/).
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { reportedMessages } from '../../rules/kinds/kinds.test-kit.ts';

const { notConforming } = checkerDiagnostics;

/** A trait whose requirement is of its `Mode`, a box of either kind, and code needing the trait. */
const waits = [
  'extern shared struct Box<T, K in Persistence>',
  'trait Waits<T>:',
  '  type Mode in Persistence',
  '  Self.Mode fn wait(self: Self, into: Box<T, Self.Mode>)',
  'fn need<W: Waits<Int>>(waiter: W): ()',
];

describe('an associated type bounded to members', () => {
  it('is refused for a type whose own is no member', () => {
    const plain = [
      'struct Plain { type Mode = Never }',
      'fn wait(self: Plain, into: Box<Int, Ista>): ()',
    ];
    const { codes, messages } = reportedMessages(...waits, ...plain, 'fn main(): need(Plain)');
    expect(codes).toEqual([notConforming.code]);
    expect(messages[0]).toContain(
      "its associated type 'Mode' to meet its bound, but Plain.Mode isn't one member",
    );
  });
});

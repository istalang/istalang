/**
 * The third way out of a kept plain parameter (§6.1): 5180 offers reading the fields first only
 * where doing so ends the keep, the parameter used for nothing but fields no keep follows.
 */

import { describe, expect, it } from 'vitest';
import { reportedMessages } from '../../check.test-kit.ts';

const declared = [
  "from '/std/runtime' import * as runtime",
  'struct Order { id: String, total: Int, lines: Array<String> }',
  'live fn charge(id: String, total: Int) -> Bool: total > 0',
  'live fn count(lines: Array<String>) -> Int: lines.length()',
  'fn shown(id: String) -> Bool: id != ""',
  'fn whole(order: Order) -> Bool: order.total > 0',
];

/** The 5180 messages of `body`, the body of an async function taking `order: Order`. */
function keptMessages(...body: readonly string[]): readonly string[] {
  const subject = [
    'ista async fn subject(order: Order) -> Bool:',
    ...body.map((line) => `  ${line}`),
  ];
  const { codes, messages } = reportedMessages(...declared, ...subject);
  return messages.filter((_, index) => codes[index] === 5180);
}

const offer = "or read the fields first: 'const id = order.id'";

describe('a kept plain parameter read only for its fields', () => {
  it('offers reading the fields first where a kept closure reads nothing else of it', () => {
    const messages = keptMessages('await runtime.delegate charge(order.id, order.total)');
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain("write 'esc order', keep a clone(order), ");
    expect(messages[0]).toContain(offer);
  });

  it('offers it where the body reads such fields outside the closure too', () => {
    const [message] = keptMessages(
      'const isShown = shown(order.id)',
      'isShown and await runtime.delegate charge(order.id, order.total)',
    );
    expect(message).toContain(offer);
  });

  it.each([
    ['the closure reads a field a keep follows', ['await runtime.delegate count(order.lines) > 0']],
    [
      'the body reads such a field outside the closure',
      [
        'const n = order.lines.length()',
        'await runtime.delegate charge(order.id, order.total + n)',
      ],
    ],
    [
      'the body uses the parameter whole',
      ['const ok = whole(order)', 'ok and await runtime.delegate charge(order.id, order.total)'],
    ],
    ['the closure uses the parameter whole', ['await runtime.delegate whole(order)']],
  ])('offers only esc and a clone where %s', (_, body) => {
    const [message] = keptMessages(...body);
    expect(message).toContain("write 'esc order', or keep a clone(order)");
    expect(message).not.toContain('read the fields first');
  });
});

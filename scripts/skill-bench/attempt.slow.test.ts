/**
 * Attempts at a task end to end, by a model that says what a test wrote, on the real worker: a repair, an
 * answer that never checks, one that never ends, and that the hidden tests stay hidden.
 */

import { afterAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../test/timeouts.ts';
import { type AttemptResult, attempted } from './attempt.ts';
import { graderOf } from './grading/grader.ts';
import type { Conversation, Model } from './models/model.ts';
import { taskNamed } from './tasks.ts';

const limits = { start: longTestTimeout, request: 15_000 };
const grader = graderOf('plain', limits);
afterAll(() => grader.close());

const task = taskNamed('json-intake');
const solution = task.solution.get('orders.ista') ?? '';
const answer = (text: string) => `FILE: orders.ista\n\`\`\`ista\n${text}\`\`\``;

/** An attempt by a model giving `replies` in turn, and the conversations it was sent. */
async function attemptBy(
  ...replies: readonly string[]
): Promise<{ readonly result: AttemptResult; readonly sent: readonly Conversation[] }> {
  const sent: Conversation[] = [];
  const model: Model = {
    id: 'scripted',
    reply: ({ system, messages }) => {
      sent.push({ system, messages: [...messages] });
      const text = replies[sent.length - 1] ?? 'I have nothing more to say.';
      return Promise.resolve({ text, cutOff: false, inputTokens: 1, outputTokens: 1, cost: 0.5 });
    },
  };
  const result = await attempted({
    task,
    setup: { text: '', references: new Map([['references/std.md', 'The std.']]) },
    model,
    grader,
    kit: '',
    name: 'attempt-test',
  });
  return { result, sent };
}

describe('attempted', { timeout: longTestTimeout }, () => {
  it('passes a right answer', async () => {
    const { result } = await attemptBy(answer(solution));
    expect(result).toMatchObject({ outcome: 'passed', repairs: 0, reasons: [], cost: 0.5 });
  });

  it('sends back what the compiler says, and counts the repair', async () => {
    const { result, sent } = await attemptBy(answer('fn readOrder(): nothing\n'), answer(solution));
    expect(result).toMatchObject({ outcome: 'passed', repairs: 1, inputTokens: 2 });
    expect(result.rounds[0]?.errors).toMatchObject([{ code: 4000 }]);
    expect(sent[1]?.messages.at(-1)?.text).toContain("'nothing' is not declared");
  });

  it('gives up on an answer that never checks, after three repairs', async () => {
    const { result, sent } = await attemptBy();
    expect(result).toMatchObject({ outcome: 'refused', repairs: 3 });
    expect(sent).toHaveLength(4);
  });

  it('ends with a reply cut off, which holds no answer', async () => {
    const cutOff = { text: '', cutOff: true, inputTokens: 1, outputTokens: 9, cost: 0.5 };
    const model: Model = { id: 'cut', reply: () => Promise.resolve(cutOff) };
    const setup = { text: '', references: new Map() };
    const result = await attempted({ task, setup, model, grader, kit: '', name: 'cut-test' });
    expect(result).toMatchObject({ outcome: 'refused', repairs: 0, cost: 0.5 });
  });

  it('fails a wrong answer, telling the model nothing of the hidden tests', async () => {
    const [wrong] = task.wrong;
    const { result, sent } = await attemptBy(answer(wrong?.files.get('orders.ista') ?? ''));
    expect(result.outcome).toBe('failed');
    expect(result.reasons).not.toEqual([]);
    expect(sent).toHaveLength(1);
  });

  it('stops a program that never ends, and grades the next answer', async () => {
    const endless = solution.replace(
      'fn totalCents(order: Order) -> Int:\n',
      'fn totalCents(order: Order) -> Int:\n  let turns = 0\n  while turns >= 0: turns += 1\n',
    );
    expect(endless).not.toBe(solution);
    const { result } = await attemptBy(answer(endless));
    expect(result.outcome).toBe('failed');
    expect(result.reasons[0]).toContain('still running');
    expect((await attemptBy(answer(solution))).result.outcome).toBe('passed');
  });

  it('sends a reference asked for, which is no repair', async () => {
    const { result, sent } = await attemptBy('READ references/std.md', answer(solution));
    expect(result).toMatchObject({ outcome: 'passed', repairs: 0, reads: ['references/std.md'] });
    expect(sent[1]?.messages.at(-1)?.text).toContain('The std.');
  });
});

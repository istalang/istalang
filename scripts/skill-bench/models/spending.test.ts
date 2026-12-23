/**
 * The spending cap: the ledger on disk, and that DeepSeek's client sends nothing whose worst case would
 * pass it.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deepSeek } from './openrouter.ts';
import { CapReached, ledgerAt } from './spending.ts';

let folder = '';
let path = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'ledger-'));
  path = join(folder, 'runs/ledger.jsonl');
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

describe('ledgerAt', () => {
  it('counts what is booked until its cost is known, across ledgers of one file', () => {
    const first = ledgerAt(path, 1).book(0.6);
    expect(ledgerAt(path, 1).total()).toBeCloseTo(0.6);
    expect(() => ledgerAt(path, 1).book(0.5)).toThrow(CapReached);
    first.settle(0.1);
    expect(ledgerAt(path, 1).total()).toBeCloseTo(0.1);
    ledgerAt(path, 1).book(0.5);
    expect(ledgerAt(path, 1).total()).toBeCloseTo(0.6);
  });

  it('books nothing it refuses', () => {
    const ledger = ledgerAt(path, 1);
    expect(() => ledger.book(1)).toThrow(CapReached);
    expect(ledger.total()).toBe(0);
  });
});

const conversation = { system: 'You write.', messages: [{ role: 'user' as const, text: 'Do.' }] };

const answering = (cost: number) =>
  vi.fn<typeof fetch>(() =>
    Promise.resolve(
      Response.json({
        choices: [{ message: { content: 'Done.' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 10, completion_tokens: 5, cost },
      }),
    ),
  );

describe('deepSeek', () => {
  it('books what a reply cost', async () => {
    const ledger = ledgerAt(path, 1);
    const reply = await deepSeek('key', ledger, { send: answering(0.002) }).reply(conversation);
    expect(reply).toEqual({
      text: 'Done.',
      cutOff: false,
      inputTokens: 10,
      outputTokens: 5,
      cost: 0.002,
    });
    expect(ledger.total()).toBeCloseTo(0.002);
  });

  it('sends nothing whose worst case would pass the cap', async () => {
    const send = answering(0);
    const ledger = ledgerAt(path, 1);
    ledger.book(0.995).settle(0.995);
    await expect(deepSeek('key', ledger, { send }).reply(conversation)).rejects.toThrow(CapReached);
    expect(send).not.toHaveBeenCalled();
    expect(ledger.total()).toBeCloseTo(0.995);
  });

  it('counts a long prompt in a request’s worst case', async () => {
    const send = answering(0);
    const ledger = ledgerAt(path, 0.05);
    const long = { ...conversation, system: 'é'.repeat(1_000_000) };
    await expect(deepSeek('key', ledger, { send }).reply(long)).rejects.toThrow(CapReached);
    expect(send).not.toHaveBeenCalled();
  });

  it('asks again when the network loses a request, which stays booked in full', async () => {
    const ledger = ledgerAt(path, 1);
    const send = answering(0.002);
    send.mockRejectedValueOnce(new Error('reset'));
    const reply = await deepSeek('key', ledger, { send, pause: 0 }).reply(conversation);
    expect(reply.text).toBe('Done.');
    expect(ledger.total()).toBeGreaterThan(0.005);
  });

  it('books nothing for a request that never got a connection', async () => {
    const ledger = ledgerAt(path, 1);
    const send = answering(0.002);
    const cause = Object.assign(new Error('timeout'), { code: 'UND_ERR_CONNECT_TIMEOUT' });
    send.mockRejectedValueOnce(new TypeError('fetch failed', { cause }));
    await deepSeek('key', ledger, { send, pause: 0 }).reply(conversation);
    expect(ledger.total()).toBeCloseTo(0.002);
  });

  it('gives up on a provider that keeps refusing, which costs nothing', async () => {
    const ledger = ledgerAt(path, 1);
    const send = vi.fn<typeof fetch>(() => Promise.resolve(new Response('busy', { status: 429 })));
    await expect(deepSeek('key', ledger, { send, pause: 0 }).reply(conversation)).rejects.toThrow(
      '429 busy',
    );
    expect(ledger.total()).toBe(0);
  });
});

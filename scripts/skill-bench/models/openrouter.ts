/**
 * DeepSeek through OpenRouter.
 *
 * - **A dated model id,** so runs weeks apart ask the same model.
 * - **`max_price` holds the provider OpenRouter picks to the listed price,** which makes a request's worst
 *   case a bound: its prompt at one token a byte, which no tokenizer exceeds, and its whole output limit.
 * - **No reasoning,** in every setup alike. Reasoning, even at low effort, it passed the most a reply may hold
 *   in half its first replies, answering nothing, which measured the limit. Without, it is the weaker
 *   writer beside Claude, whose mistakes show what a text fails to teach, at a tenth of a cent an attempt.
 * - **A request refused or lost is asked again,** for some minutes, since neither is an answer. One the network lost
 *   may have been answered and paid for, so it stays booked in full, unless it never got a connection.
 */

import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import type { Conversation, Model, Reply } from './model.ts';
import type { Ledger } from './spending.ts';

const id = 'deepseek/deepseek-v4.1-flash-1214';
const endpoint = 'https://openrouter.ai/api/v1/chat/completions';

/** Dollars per million tokens, as OpenRouter lists the model (2026-12-22). */
const price = { prompt: 0.034, completion: 0.46 };
const million = 1_000_000;

/** What a reply may hold at most, its reasoning included. */
const outputLimit = 16_000;

/** With the pauses between them, enough to outlast some ten minutes without a network. */
const attempts = 8;
const firstPause = 5000;
const replyLimit = 900_000;
/** How much of an error's text is shown. */
const shownLimit = 500;

const responseSchema = z.object({
  choices: z.tuple([
    z.object({
      message: z.object({ content: z.string().nullable() }),
      finish_reason: z.string().nullable(),
    }),
  ]),
  usage: z.object({
    prompt_tokens: z.number(),
    completion_tokens: z.number(),
    cost: z.number(),
  }),
});

/** DeepSeek, asked with `key`, each request booked in `ledger` before it is sent. */
export function deepSeek(key: string, ledger: Ledger, options: ClientOptions = {}): Model {
  const { send = fetch, pause = firstPause } = options;
  /** The reply to one request, or why there is none. */
  const asked = async (body: string): Promise<Reply | Error> => {
    const booking = ledger.book(worstCostOf(body));
    let response: Response;
    let text: string;
    try {
      response = await send(endpoint, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body,
        signal: AbortSignal.timeout(replyLimit),
      });
      text = await response.text();
    } catch (cause) {
      if (neverConnected(cause)) {
        booking.settle(0);
      }
      return new Error('The network lost a request to OpenRouter.', { cause });
    }
    const read = response.ok ? responseSchema.safeParse(jsonOf(text)) : undefined;
    if (read?.success === true) {
      booking.settle(read.data.usage.cost);
      return replyOf(read.data);
    }
    if (!response.ok) {
      booking.settle(0);
    }
    return new Error(`OpenRouter gave no reply: ${response.status} ${text.slice(0, shownLimit)}`);
  };
  return {
    id,
    reply: async (conversation) => {
      const body = bodyOf(conversation);
      for (let attempt = 1; ; attempt += 1) {
        // biome-ignore lint/performance/noAwaitInLoops: an attempt follows the failure of the last.
        const reply = await asked(body);
        if (!(reply instanceof Error)) {
          return reply;
        }
        if (attempt === attempts) {
          throw reply;
        }
        await delay(pause * attempt ** 2);
      }
    },
  };
}

/** What Node calls the failures that come before a connection stands. */
const connectionFailures: ReadonlySet<unknown> = new Set([
  'UND_ERR_CONNECT_TIMEOUT',
  'ECONNREFUSED',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'ENOTFOUND',
  'EAI_AGAIN',
]);

/** Whether `fetch` failed with `error` before anything of the request was sent. */
function neverConnected(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : undefined;
  return cause instanceof Error && 'code' in cause && connectionFailures.has(cause.code);
}

/** What a test replaces: how a request is sent, and how long the first pause after a failure is. */
interface ClientOptions {
  readonly send?: typeof fetch;
  readonly pause?: number;
}

function replyOf({ choices: [choice], usage }: z.infer<typeof responseSchema>): Reply {
  return {
    text: choice.message.content ?? '',
    cutOff: choice.finish_reason === 'length',
    inputTokens: usage.prompt_tokens,
    outputTokens: usage.completion_tokens,
    cost: usage.cost,
  };
}

function bodyOf({ system, messages }: Conversation): string {
  return JSON.stringify({
    model: id,
    messages: [
      { role: 'system', content: system },
      ...messages.map(({ role, text }) => ({ role, content: text })),
    ],
    max_tokens: outputLimit,
    reasoning: { enabled: false },
    provider: { max_price: price },
    usage: { include: true },
  });
}

/** What the request `body` may cost at most, in dollars (the banner). */
function worstCostOf(body: string): number {
  return (Buffer.byteLength(body) * price.prompt + outputLimit * price.completion) / million;
}

function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

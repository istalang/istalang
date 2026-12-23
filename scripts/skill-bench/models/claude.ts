/**
 * Claude through the local `claude` CLI, on the person's own subscription, seeing nothing of this machine:
 * `--safe-mode` leaves out CLAUDE.md, memory, skills, plugins, hooks and MCP servers, `--tools ""` every
 * tool, `--setting-sources ""` the settings, `--system-prompt` the CLI's own prompt, and it runs in an
 * empty folder. What is left of the CLI's, which no flag drops, is some 500 tokens, the same in
 * every setup: that it is an agent of the Claude Agent SDK, a note on time estimates, the account's e-mail
 * address, the machine and the date.
 *
 * The CLI takes one prompt, so a later turn is sent as the conversation so far, told in one.
 */

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import type { Conversation, Model } from './model.ts';

const id = 'claude-opus-5-6';
const replyLimit = 900_000;
/** How much of what it printed an error shows. */
const shownLimit = 500;

const resultSchema = z.object({
  is_error: z.boolean(),
  result: z.string(),
  stop_reason: z.string().nullable(),
  usage: z.object({
    input_tokens: z.number(),
    cache_creation_input_tokens: z.number(),
    cache_read_input_tokens: z.number(),
    output_tokens: z.number(),
  }),
});

export const claude: Model = {
  id,
  reply: async (conversation) => {
    const {
      is_error: failed,
      stop_reason: stopReason,
      result,
      usage,
    } = resultSchema.parse(JSON.parse(await ran(conversation)));
    if (failed) {
      throw new Error(`Claude gave no reply: ${result}`);
    }
    return {
      text: result,
      cutOff: stopReason === 'max_tokens',
      inputTokens:
        usage.input_tokens + usage.cache_creation_input_tokens + usage.cache_read_input_tokens,
      outputTokens: usage.output_tokens,
      cost: undefined,
    };
  },
};

/** The CLI's arguments, but its prompt, which its input holds. */
export function argumentsFor(system: string): readonly string[] {
  return [
    '-p',
    '--safe-mode',
    ...['--tools', ''],
    ...['--setting-sources', ''],
    '--no-session-persistence',
    ...['--model', id],
    ...['--output-format', 'json'],
    ...['--system-prompt', system],
  ];
}

/** `messages` as the one prompt the CLI takes. */
export function promptOf(messages: Conversation['messages']): string {
  const [first, ...later] = messages;
  return [
    first?.text ?? '',
    ...later.map(({ role, text }) =>
      role === 'assistant' ? `# Your answer\n\n${text}` : `# What came of it\n\n${text}`,
    ),
  ].join('\n\n');
}

function ran({ system, messages }: Conversation): Promise<string> {
  const folder = mkdtempSync(join(tmpdir(), 'skill-bench-'));
  return new Promise<string>((resolve, reject) => {
    const cli = spawn('claude', argumentsFor(system), {
      cwd: folder,
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: replyLimit,
    });
    let output = '';
    let errors = '';
    cli.stdout.setEncoding('utf8').on('data', (text: string) => {
      output += text;
    });
    cli.stderr.setEncoding('utf8').on('data', (text: string) => {
      errors += text;
    });
    cli.on('error', reject);
    cli.on('close', (code) => {
      if (code === 0) {
        resolve(output);
      } else {
        reject(new Error(`claude ended with ${code}: ${errors}${output.slice(0, shownLimit)}`));
      }
    });
    cli.stdin.end(promptOf(messages));
  }).finally(() => rmSync(folder, { recursive: true, force: true }));
}

/**
 * One attempt at a task: the conversation with the model, from the task to an answer that is graded.
 *
 * - An answer the compiler refuses goes back with what it said, at most `repairLimit` times; so does one no
 *   file can be read from. One that checks is graded, and what the hidden tests say is never sent.
 * - A reply cut off at the most it may hold ends the attempt, unanswered: it cost the most a reply can, and a
 *   model that reasons past the limit once does so again.
 * - Where the setup has references, the model may ask for some first, at most `readLimit` times.
 */

import { answerFormat, answerOf, readFormat } from './answer.ts';
import type { Grader } from './grading/grader.ts';
import { judged } from './grading/grading.ts';
import type { CompileError } from './grading/protocol.ts';
import type { Message, Model } from './models/model.ts';
import type { Setup } from './setups.ts';
import type { Files, Task } from './tasks.ts';

const repairLimit = 3;
const readLimit = 3;

/** How much of what the compiler says is sent back: its first errors, which the others often follow. */
const outputLimit = 12_000;

/** What a model answered in one turn, and what came of it. */
interface Round {
  readonly reply: string;
  /** The errors of its files; none for an answer that checks, or without files. */
  readonly errors: readonly CompileError[];
  /** What was sent back; undefined once the answer was graded, or the repairs were spent. */
  readonly feedback: string | undefined;
}

export interface AttemptResult {
  /** `refused` is an answer that never checked, or never came. */
  readonly outcome: 'passed' | 'failed' | 'refused';
  readonly rounds: readonly Round[];
  readonly repairs: number;
  /** The references it read. */
  readonly reads: readonly string[];
  /** Why it didn't pass. */
  readonly reasons: readonly string[];
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cost: number;
}

export interface AttemptOptions {
  readonly task: Task;
  readonly setup: Setup;
  readonly model: Model;
  readonly grader: Grader;
  /** The library an app task uses, as its prompt shows it. */
  readonly kit: string;
  /** Names the attempt's package on disk. */
  readonly name: string;
}

export async function attempted(options: AttemptOptions): Promise<AttemptResult> {
  const { task, setup, model, kit } = options;
  const system = systemPrompt(setup);
  const messages: Message[] = [{ role: 'user', text: taskPrompt(task, kit) }];
  const rounds: Round[] = [];
  const reads: string[] = [];
  const spent = { inputTokens: 0, outputTokens: 0, cost: 0 };
  let repairs = 0;
  for (;;) {
    // biome-ignore lint/performance/noAwaitInLoops: each turn answers the one before it.
    const answered = await model.reply({ system, messages });
    const reply = answered.text;
    spent.inputTokens += answered.inputTokens;
    spent.outputTokens += answered.outputTokens;
    spent.cost += answered.cost ?? 0;
    const turn = answered.cutOff ? unanswered : await turnOf(reply, options, reads);
    const errors = turn.kind === 'refused' ? turn.errors : [];
    const end = endOf(turn, repairs);
    if (end !== undefined) {
      rounds.push({ reply, errors, feedback: undefined });
      return { ...end, rounds, repairs, reads, ...spent };
    }
    const { feedback } = turn;
    repairs += turn.kind === 'refused' ? 1 : 0;
    rounds.push({ reply, errors, feedback });
    messages.push({ role: 'assistant', text: reply }, { role: 'user', text: feedback });
  }
}

/** What comes of a reply cut off. */
const unanswered: Turn = {
  kind: 'unanswered',
  reasons: ['its reply was cut off before it answered'],
  feedback: '',
};

/** How the attempt ends with `turn`, after `repairs` repairs; undefined where the model answers again. */
function endOf(
  turn: Turn,
  repairs: number,
): Pick<AttemptResult, 'outcome' | 'reasons'> | undefined {
  if (turn.kind === 'unanswered') {
    return { outcome: 'refused', reasons: turn.reasons };
  }
  if (turn.kind === 'graded') {
    return { outcome: turn.reasons.length === 0 ? 'passed' : 'failed', reasons: turn.reasons };
  }
  return turn.kind === 'refused' && repairs === repairLimit
    ? {
        outcome: 'refused',
        reasons: turn.errors.length > 0 ? turn.errors.map(said) : [turn.feedback],
      }
    : undefined;
}

/** What came of a reply: graded, a reference sent, or refused with what to do about it, and what is sent back. */
type Turn =
  | { readonly kind: 'graded'; readonly reasons: readonly string[]; readonly feedback: '' }
  | { readonly kind: 'unanswered'; readonly reasons: readonly string[]; readonly feedback: '' }
  | { readonly kind: 'read'; readonly feedback: string }
  | {
      readonly kind: 'refused';
      readonly errors: readonly CompileError[];
      readonly feedback: string;
    };

async function turnOf(
  reply: string,
  { task, setup, grader, name }: AttemptOptions,
  reads: string[],
): Promise<Turn> {
  const answer = answerOf(reply);
  if (answer.kind === 'refused') {
    return { kind: 'refused', errors: [], feedback: answer.why };
  }
  if (answer.kind === 'read') {
    const text = setup.references.get(answer.reference);
    if (text === undefined || reads.length === readLimit) {
      const why = text === undefined ? 'There is no such reference.' : 'You have read enough.';
      return { kind: 'refused', errors: [], feedback: `${why} Answer with files.` };
    }
    reads.push(answer.reference);
    return { kind: 'read', feedback: `${text}\n\nNow do the task.` };
  }
  const judgement = await judged(task, answer.files, name, grader);
  if (judgement.kind === 'refused') {
    const { output, errors } = judgement;
    const feedback = `\`ista check\` refuses it:\n\n\`\`\`\n${shortened(output)}\n\`\`\`\n\nAnswer again, with every file whole.`;
    return { kind: 'refused', errors, feedback };
  }
  const reasons = judgement.kind === 'failed' ? judgement.reasons : [];
  return { kind: 'graded', reasons, feedback: '' };
}

function said({ code, message }: CompileError): string {
  return `error ${code}: ${message}`;
}

function shortened(output: string): string {
  return output.length <= outputLimit
    ? output.trimEnd()
    : `${output.slice(0, output.lastIndexOf('\n\n', outputLimit))}\n\n… and more`;
}

/** What a model is told before any task: the setup's text, and how to answer. */
export function systemPrompt({ text, references }: Setup): string {
  return [
    ...(text === '' ? [] : [text.trimEnd(), '---']),
    'You write programs in Istalang, a statically typed language whose compiler is `ista`. You are given a task and the files of a package. Your files are laid over it, checked with `ista check`, then tested by tests you are not shown.',
    answerFormat,
    ...(references.size > 0 ? [readFormat] : []),
  ].join('\n\n');
}

/** The task as a model is asked it: what to do, the package's files, and the library it links. */
export function taskPrompt({ prompt, start, base }: Task, kit: string): string {
  return [
    '# Task',
    prompt.trim(),
    '# The package',
    ...(start.size > 0 ? filesShown(start) : ['It holds no module yet.']),
    ...(base === 'app'
      ? [
          '# The library it links',
          'What these modules export, as their documentation shows it: a default is written `…`.',
          kit,
        ]
      : []),
  ].join('\n\n');
}

function filesShown(files: Files): readonly string[] {
  return [...files].map(([path, text]) => `FILE: ${path}\n\`\`\`ista\n${text.trimEnd()}\n\`\`\``);
}

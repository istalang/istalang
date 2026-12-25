/**
 * A run's report: what each model did with each setup, over all tasks, by set of tasks (tuning and
 * held out, which a result quoted says apart) and task by task, the errors it met and why its answers
 * failed. The errors by count are what an edit of the skill starts from.
 *
 * The errors and failures of held-out tasks are left out: whoever edits the skill reads this, and those
 * tasks tell something only while no edit was made for them.
 *
 * `reports/` keeps the reports of results we quote; what they are made from stays in `.runs/`.
 */

import type { CompileError } from './grading/protocol.ts';
import { dollarsOf } from './models/spending.ts';
import type { Attempt } from './run.ts';
import { taskNamed, taskNames, taskSets } from './tasks.ts';

/** How many of the errors met most are listed. */
const errorsListed = 40;
/** How much of a failure's reason is shown. */
const reasonLimit = 200;
const percent = 100;

/**
 * Those of `attempts` made with the texts last measured: a run taken up again after an edit holds attempts
 * of both, and a rate over two texts is of neither.
 */
function ofLastTexts(attempts: readonly Attempt[]): readonly Attempt[] {
  const inOrder = attempts.toSorted((first, second) => first.at.localeCompare(second.at));
  const setups = new Map(inOrder.map(({ setup, setupHash }) => [setup, setupHash]));
  const tasks = new Map(inOrder.map(({ task, taskHash }) => [task, taskHash]));
  return attempts.filter(
    ({ setup, setupHash, task, taskHash }) =>
      setups.get(setup) === setupHash && tasks.get(task) === taskHash,
  );
}

/** The report of the attempts `kept`, `spent` being the ledger's total, as Markdown. */
export function reportOf(kept: readonly Attempt[], spent: number): string {
  const attempts = ofLastTexts(kept);
  const groups = grouped(attempts, ({ model, setup }) => `${model} · ${setup}`);
  const tuningGroups = new Map(
    [...groups].map(([name, group]) => [
      name,
      group.filter(({ task }) => taskNamed(task).set === 'tuning'),
    ]),
  );
  return `${[
    frontMatter(attempts),
    '# Skill benchmark',
    `${attempts.length} attempts, ${Math.max(...attempts.map(({ samplesAsked }) => samplesAsked))} samples asked of each task. Spent through OpenRouter so far, over every run: ${dollarsOf(spent)}.`,
    '## By model and setup',
    summaryTable(groups),
    '## By set of tasks',
    'Answers that passed. A result quoted says each set apart: the tuning tasks are what the skill was edited for, the held-out ones say whether that carries over.',
    setTable(groups),
    '## By task',
    'Answers that passed, of the attempts kept.',
    taskTable(attempts, groups),
    '## Errors met',
    'Each error the compiler reported in an answer to a tuning task, repairs included.',
    errorTable(tuningGroups),
    '## Why answers failed',
    'Tuning tasks only.',
    failures(tuningGroups),
    '## What was measured',
    measuredTable(attempts),
  ].join('\n\n')}\n`;
}

type Groups = ReadonlyMap<string, readonly Attempt[]>;

function frontMatter(attempts: readonly Attempt[]): string {
  const day =
    attempts
      .map(({ at }) => at)
      .toSorted()
      .at(-1)
      ?.slice(0, 'yyyy-mm-dd'.length) ?? '';
  const setups = [...new Set(attempts.map(({ setup }) => setup))].join(', ');
  return [
    '---',
    `description: how models did on the skill benchmark with the setups ${setups} — read before editing the skill, or quoting its results`,
    'owner: tech-lead',
    'status: active',
    'applies_to: skills/ista',
    `last_verified: ${day}`,
    `last_updated: ${day}`,
    'tags: [benchmark, skill]',
    '---',
  ].join('\n');
}

function summaryTable(groups: Groups): string {
  return table(
    [
      'Model and setup',
      'Attempts',
      'Passed first try',
      'Passed',
      'Repairs',
      'Tokens in',
      'Tokens out',
      'Cost',
    ],
    [...groups].map(([name, attempts]) => [
      name,
      `${attempts.length}`,
      share(attempts, ({ outcome, repairs }) => outcome === 'passed' && repairs === 0),
      share(attempts, hasPassed),
      mean(attempts, ({ repairs }) => repairs).toFixed(1),
      mean(attempts, ({ inputTokens }) => inputTokens).toFixed(0),
      mean(attempts, ({ outputTokens }) => outputTokens).toFixed(0),
      costOf(attempts),
    ]),
  );
}

function setTable(groups: Groups): string {
  return table(
    ['Model and setup', ...taskSets],
    [...groups].map(([name, attempts]) => [
      name,
      ...taskSets.map((set) => {
        const tried = attempts.filter(({ task }) => taskNamed(task).set === set);
        return tried.length === 0 ? '—' : `${passedOf(tried)} (${share(tried, hasPassed)})`;
      }),
    ]),
  );
}

const hasPassed = ({ outcome }: Attempt): boolean => outcome === 'passed';

/** How many of `tried` passed, of how many. */
const passedOf = (tried: readonly Attempt[]): string =>
  `${tried.filter(hasPassed).length}/${tried.length}`;

/** What a group cost; nothing for a model paid by subscription. */
function costOf(attempts: readonly Attempt[]): string {
  const cost = sum(attempts, (attempt) => attempt.cost);
  return cost === 0 ? '—' : dollarsOf(cost);
}

function taskTable(attempts: readonly Attempt[], groups: Groups): string {
  return table(
    ['Task', 'Set', ...groups.keys()],
    taskNames
      .filter((name) => attempts.some(({ task }) => task === name))
      .map((task) => [
        task,
        taskNamed(task).set,
        ...[...groups.values()].map((group) => {
          const tried = group.filter((attempt) => attempt.task === task);
          return passedOf(tried);
        }),
      ]),
  );
}

function errorTable(groups: Groups): string {
  const errorsOf = (attempts: readonly Attempt[]) =>
    attempts.flatMap(({ rounds }) => rounds.flatMap(({ errors }) => errors));
  const byCode = grouped([...groups.values()].flatMap(errorsOf), ({ code }) => `${code}`);
  const counts = [...groups.values()].map((attempts) =>
    grouped(errorsOf(attempts), ({ code }) => `${code}`),
  );
  return table(
    ['Error', 'Such as', ...groups.keys(), 'All'],
    [...byCode]
      .toSorted(([, first], [, second]) => second.length - first.length)
      .slice(0, errorsListed)
      .map(([code, errors]) => [
        code,
        example(errors),
        ...counts.map((count) => `${count.get(code)?.length ?? 0}`),
        `${errors.length}`,
      ]),
  );
}

/** The message met most among `errors`. */
function example(errors: readonly CompileError[]): string {
  const [most] = [...grouped(errors, ({ message }) => message)].toSorted(
    ([, first], [, second]) => second.length - first.length,
  );
  return most?.[0] ?? '';
}

function failures(groups: Groups): string {
  return [...groups]
    .map(([name, attempts]) => {
      const failed = attempts.filter(({ outcome }) => outcome !== 'passed');
      const lines = failed.map(
        ({ task, sample, outcome, reasons }) =>
          `- ${task} ${sample}, ${outcome}: ${inline(reasons.at(0) ?? '')}${reasons.length > 1 ? ` (and ${reasons.length - 1} more)` : ''}`,
      );
      return `### ${name}\n\n${lines.length > 0 ? lines.join('\n') : 'None did.'}`;
    })
    .join('\n\n');
}

/** The texts measured: a setup's length is of the text sent with every task. */
function measuredTable(attempts: readonly Attempt[]): string {
  const setups = attempts.map(({ setup, setupTokens, setupHash }) => [
    `setup ${setup}`,
    `${setupTokens}`,
    setupHash,
  ]);
  const tasks = attempts.map(({ task, taskHash }) => [`task ${task}`, '', taskHash]);
  const kits = attempts.flatMap(({ kitHash }) =>
    kitHash === undefined ? [] : [["the kit's declarations", '', kitHash]],
  );
  const rows = [...setups, ...kits, ...tasks];
  return table(
    ['What', 'Tokens', 'Hash'],
    [...grouped(rows, (cells) => cells.join(' ')).values()].flatMap((same) => same.slice(0, 1)),
  );
}

function table(head: readonly string[], rows: readonly (readonly string[])[]): string {
  const line = (cells: readonly string[]) => `| ${cells.map(inline).join(' | ')} |`;
  return [line(head), `|${head.map(() => ' --- |').join('')}`, ...rows.map(line)].join('\n');
}

/** `text` as one line of Markdown that no table or tag breaks. */
function inline(text: string): string {
  const line = text.replaceAll(/\s+/gu, ' ').trim();
  const short = line.length > reasonLimit ? `${line.slice(0, reasonLimit)}…` : line;
  return short.replaceAll('|', '\\|').replaceAll('<', '&lt;');
}

function grouped<Item>(
  items: readonly Item[],
  keyOf: (item: Item) => string,
): ReadonlyMap<string, readonly Item[]> {
  return Map.groupBy(items, keyOf);
}

function share(attempts: readonly Attempt[], holds: (attempt: Attempt) => boolean): string {
  return `${((attempts.filter(holds).length / attempts.length) * percent).toFixed(0)} %`;
}

function sum(attempts: readonly Attempt[], of: (attempt: Attempt) => number): number {
  return attempts.reduce((total, attempt) => total + of(attempt), 0);
}

function mean(attempts: readonly Attempt[], of: (attempt: Attempt) => number): number {
  return sum(attempts, of) / attempts.length;
}

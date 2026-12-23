/**
 * A run: every task asked of, tried several times by, each model under each setup, each attempt kept in
 * `.runs/results/<label>/` as it ends.
 *
 * - **A kept attempt is named by the texts it came from,** the setup's and the task's, its tests included, so
 *   a run given a label it had before asks for what is missing and what changed since, never what stands. It
 *   can't see a change to the compiler, the grading or how a model is asked: that is a run of its own, under a new label.
 * - **Every attempt under way ends before the run does,** whatever stops it, a failed request or the spending
 *   cap: closing the graders under one would record a right answer as a wrong one.
 * - Attempts of one model run side by side, since they mostly wait for it; packages are graded one at a
 *   time by each base's grader.
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type AttemptResult, attempted, systemPrompt, taskPrompt } from './attempt.ts';
import { type Grader, graderOf } from './grading/grader.ts';
import { runsFolder } from './grading/grading.ts';
import { kitDeclarations } from './kit.ts';
import type { Model } from './models/model.ts';
import { CapReached } from './models/spending.ts';
import { type Setup, type SetupName, setupNamed } from './setups.ts';
import { type Base, baseFiles, baseHelpers, type Task, taskNamed } from './tasks.ts';
import { tokensOf } from './tokens.ts';

/** What was attempted, and the texts it was given. */
interface AttemptIdentity {
  readonly model: string;
  readonly setup: SetupName;
  readonly task: string;
  readonly sample: number;
  /** How many samples its run asked for: a run that stopped early keeps fewer. */
  readonly samplesAsked: number;
  /** Of the kit's declarations, for an app task. */
  readonly kitHash?: string;
  /** How long the setup's text is, by `tokensOf`. */
  readonly setupTokens: number;
  /** Of what the setup teaches, its references included. */
  readonly setupHash: string;
  readonly taskHash: string;
}

export interface Attempt extends AttemptIdentity, AttemptResult {
  readonly at: string;
}

export interface RunPlan {
  readonly label: string;
  readonly models: readonly Model[];
  readonly setups: readonly SetupName[];
  readonly tasks: readonly string[];
  readonly samples: number;
  /** How many attempts of one model run side by side. */
  readonly width: number;
}

/** Runs what `plan` has not run yet, telling each attempt that ends. */
export async function runBenchmark(plan: RunPlan, tell: (line: string) => void): Promise<void> {
  const graders = new Map<Base, Grader>();
  const graderFor = (base: Base) => {
    const grader = graders.get(base) ?? graderOf(base);
    graders.set(base, grader);
    return grader;
  };
  const tasks = plan.tasks.map(taskNamed);
  const kit = tasks.some(({ base }) => base === 'app') ? kitDeclarations() : '';
  mkdirSync(resultsFolder(plan.label), { recursive: true });
  const ended = await Promise.allSettled(
    plan.models.map(async (model) => {
      const waiting = attemptsOf(plan, model, tasks, kit).filter(({ path }) => !existsSync(path));
      await sideBySide(plan.width, waiting, async ({ task, setup, identity, name, path }) => {
        const grader = graderFor(task.base);
        const result = await attempted({ task, setup, model, grader, kit, name });
        const attempt: Attempt = { ...identity, at: new Date().toISOString(), ...result };
        writeFileSync(path, `${JSON.stringify(attempt, null, 2)}\n`);
        tell(`${attempt.outcome} ${name} (${attempt.repairs} repairs)`);
      });
    }),
  );
  for (const grader of graders.values()) {
    grader.close();
  }
  for (const reason of reasonsIn(ended)) {
    if (!(reason instanceof CapReached)) {
      throw reason;
    }
    tell(`Stopped: ${reason.message}`);
  }
}

/** Every attempt kept under `label`. */
export function attemptsKept(label: string): readonly Attempt[] {
  const folder = resultsFolder(label);
  return readdirSync(folder)
    .toSorted()
    .map((file) => JSON.parse(readFileSync(join(folder, file), 'utf8')) as Attempt);
}

function resultsFolder(label: string): string {
  return join(runsFolder, 'results', label);
}

interface PlannedAttempt {
  readonly task: Task;
  readonly setup: Setup;
  readonly identity: AttemptIdentity;
  /** Names its package on disk, and its result. */
  readonly name: string;
  readonly path: string;
}

/** What a model's id says of who made it. */
const vendor = /^.*\//u;

/** The attempts `plan` asks of `model`, one sample of everything before the next. */
function attemptsOf(
  plan: RunPlan,
  model: Model,
  tasks: readonly Task[],
  kit: string,
): readonly PlannedAttempt[] {
  const setups = plan.setups.map((name) => ({ name, setup: setupNamed(name) }));
  return Array.from({ length: plan.samples }, (_, index) => index + 1).flatMap((sample) =>
    setups.flatMap(({ name: setupName, setup }) =>
      tasks.map((task) => {
        const identity: AttemptIdentity = {
          model: model.id,
          setup: setupName,
          task: task.name,
          sample,
          samplesAsked: plan.samples,
          ...(task.base === 'app' ? { kitHash: hashOf([kit]) } : {}),
          setupTokens: tokensOf(setup.text),
          setupHash: hashOf([systemPrompt(setup), ...setup.references.values()]),
          taskHash: taskHashOf(task, kit),
        };
        const name = [
          model.id.replace(vendor, ''),
          `${setupName}-${identity.setupHash}`,
          `${task.name}-${identity.taskHash}`,
          sample,
        ].join('~');
        return {
          task,
          setup,
          identity,
          name,
          path: join(resultsFolder(plan.label), `${name}.json`),
        };
      }),
    ),
  );
}

/** Of what a task asks, and of all that grades an answer to it. */
function taskHashOf(task: Task, kit: string): string {
  const { base, grading } = task;
  const graded =
    grading.kind === 'tests'
      ? [...grading.hidden, ...baseHelpers(base)]
      : grading.mutants.flatMap(({ files }) => [...files]);
  return hashOf([taskPrompt(task, kit), ...[...baseFiles(base), ...graded].flat()]);
}

const hashLength = 8;

function hashOf(texts: readonly string[]): string {
  return createHash('sha256').update(texts.join('\0')).digest('hex').slice(0, hashLength);
}

/**
 * Runs `work` on each of `items`, `width` at a time. A failure stops what hasn't begun, and is thrown once
 * the rest has ended.
 */
async function sideBySide<Item>(
  width: number,
  items: readonly Item[],
  work: (item: Item) => Promise<void>,
): Promise<void> {
  const waiting = [...items];
  const lane = async () => {
    for (let item = waiting.shift(); item !== undefined; item = waiting.shift()) {
      try {
        // biome-ignore lint/performance/noAwaitInLoops: a lane takes one item after another.
        await work(item);
      } catch (error) {
        waiting.length = 0;
        throw error;
      }
    }
  };
  const [failure] = reasonsIn(await Promise.allSettled(Array.from({ length: width }, lane)));
  if (failure !== undefined) {
    throw failure;
  }
}

/** Why those of `ended` that failed did. */
function reasonsIn(ended: readonly PromiseSettledResult<unknown>[]): readonly unknown[] {
  return ended.flatMap((each) => (each.status === 'rejected' ? [each.reason] : []));
}

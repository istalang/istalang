/**
 * A run: every task asked of, tried several times by, each model under each setup, each attempt kept in
 * `.runs/results/<label>/` as it ends. A run given a label it had before goes on where it stopped, so a
 * long one survives a stop, and one that ended adds what is new.
 *
 * Attempts of one model run side by side, since they mostly wait for it; packages are graded one at a time
 * by each base's grader.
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
import { type SetupName, setupNamed } from './setups.ts';
import { type Base, type Task, taskNamed } from './tasks.ts';
import { tokensOf } from './tokens.ts';

/** What was attempted, and what came of it. */
export interface Attempt extends AttemptResult {
  readonly model: string;
  readonly setup: SetupName;
  readonly task: string;
  readonly sample: number;
  /** Of the system prompt, references included, and of the task's prompt, by their first characters. */
  readonly setupHash: string;
  /** How long the setup's text is, by `tokensOf`. */
  readonly setupTokens: number;
  readonly taskHash: string;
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

/** Runs what `plan` has not run yet, telling each attempt that ends; every attempt of the run. */
export async function runBenchmark(
  plan: RunPlan,
  tell: (line: string) => void,
): Promise<readonly Attempt[]> {
  const graders = new Map<Base, Grader>();
  const graderFor = (base: Base) => {
    const grader = graders.get(base) ?? graderOf(base);
    graders.set(base, grader);
    return grader;
  };
  const tasks = plan.tasks.map(taskNamed);
  const kit = tasks.some(({ base }) => base === 'app') ? kitDeclarations() : '';
  mkdirSync(resultsFolder(plan.label), { recursive: true });
  try {
    await Promise.all(
      plan.models.map(async (model) => {
        const waiting = attemptsOf(plan, model, tasks).filter(({ path }) => !existsSync(path));
        await sideBySide(plan.width, waiting, async ({ setup, task, sample, path, name }) => {
          const result = await attempted({
            task,
            setup: setupNamed(setup),
            model,
            grader: graderFor(task.base),
            kit,
            name,
          });
          const attempt: Attempt = {
            model: model.id,
            setup,
            task: task.name,
            sample,
            ...identityOf(setup, task, kit),
            at: new Date().toISOString(),
            ...result,
          };
          writeFileSync(path, `${JSON.stringify(attempt, null, 2)}\n`);
          tell(`${attempt.outcome} ${name} (${attempt.repairs} repairs)`);
        });
      }),
    );
  } catch (error) {
    if (!(error instanceof CapReached)) {
      throw error;
    }
    tell(`Stopped: ${error.message}`);
  } finally {
    for (const grader of graders.values()) {
      grader.close();
    }
  }
  return attemptsKept(plan.label);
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
  readonly setup: SetupName;
  readonly task: Task;
  readonly sample: number;
  readonly name: string;
  readonly path: string;
}

/** What a model's id says of who made it. */
const vendor = /^.*\//u;

/** The attempts `plan` asks of `model`, one sample of everything before the next. */
function attemptsOf(
  { label, setups, samples }: RunPlan,
  model: Model,
  tasks: readonly Task[],
): readonly PlannedAttempt[] {
  return Array.from({ length: samples }, (_, index) => index + 1).flatMap((sample) =>
    setups.flatMap((setup) =>
      tasks.map((task) => {
        const name = [model.id.replace(vendor, ''), setup, task.name, sample].join('~');
        return { setup, task, sample, name, path: join(resultsFolder(label), `${name}.json`) };
      }),
    ),
  );
}

/** What tells the texts an attempt was given from others. */
function identityOf(setup: SetupName, task: Task, kit: string) {
  const { text, references } = setupNamed(setup);
  return {
    setupTokens: tokensOf(text),
    setupHash: hashOf([systemPrompt({ text, references }), ...references.values()]),
    taskHash: hashOf([taskPrompt(task, kit), JSON.stringify([...hiddenOf(task)])]),
  };
}

function hiddenOf({ grading }: Task) {
  return grading.kind === 'tests' ? grading.hidden : grading.mutants.map(({ files }) => [...files]);
}

const hashLength = 12;

function hashOf(texts: readonly string[]): string {
  return createHash('sha256').update(texts.join('\0')).digest('hex').slice(0, hashLength);
}

/** Runs `work` on each of `items`, `width` at a time; the first failure stops what hasn't begun. */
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
  await Promise.all(Array.from({ length: width }, lane));
}

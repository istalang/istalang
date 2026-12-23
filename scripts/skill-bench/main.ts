/**
 * The skill benchmark: how well models write Istalang, taught by one text or another
 * (docs/work/language-docs/design.md). `npm run skill-bench -- <command>`:
 *
 * - `verify [task…]`: whether the tasks measure what they say (verify-tasks.ts); no model is asked. No test runs
 *   it, since checking the app tasks' kit takes minutes: run it before a run whose results you will quote.
 * - `run --label <name> --setups none,guide [--models deepseek,claude] [--tasks tuning|held-out|all|<names>]
 *   [--samples 1] [--width 6]`: asks the models, going on where a run of that label stopped.
 * - `report <label…> --out <name>`: writes `reports/<name>.md` from those runs.
 *
 * Asking DeepSeek needs `OPENROUTER_API_KEY` in the repository's `.env`.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs, parseEnv } from 'node:util';
import { graderOf } from './grading/grader.ts';
import { runsFolder } from './grading/grading.ts';
import { claude } from './models/claude.ts';
import type { Model } from './models/model.ts';
import { deepSeek } from './models/openrouter.ts';
import { dollarsOf, ledgerAt } from './models/spending.ts';
import { reportOf } from './report.ts';
import { attemptsKept, runBenchmark } from './run.ts';
import { setupNames } from './setups.ts';
import { type Base, benchRoot, taskNamed, taskNames } from './tasks.ts';
import { problemsOf } from './verify-tasks.ts';

/** What DeepSeek may cost the whole language-docs task, in dollars (its plan.md). */
const spendingCap = 2;

const ledger = ledgerAt(join(runsFolder, 'ledger.jsonl'), spendingCap);
const environmentFile = fileURLToPath(new URL('../../.env', import.meta.url));

const models = {
  deepseek: () => {
    const { OPENROUTER_API_KEY: key } = existsSync(environmentFile)
      ? parseEnv(readFileSync(environmentFile, 'utf8'))
      : {};
    if (key === undefined) {
      throw new Error(`Asking DeepSeek needs OPENROUTER_API_KEY in ${environmentFile}.`);
    }
    return deepSeek(key, ledger);
  },
  claude: () => claude,
} satisfies Record<string, () => Model>;

const taskSets: Readonly<Record<string, readonly string[]>> = {
  all: taskNames,
  tuning: taskNames.filter((name) => taskNamed(name).set === 'tuning'),
  'held-out': taskNames.filter((name) => taskNamed(name).set === 'held out'),
};

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    label: { type: 'string' },
    setups: { type: 'string' },
    models: { type: 'string', default: 'deepseek,claude' },
    tasks: { type: 'string', default: 'tuning' },
    samples: { type: 'string', default: '1' },
    width: { type: 'string', default: '6' },
    out: { type: 'string' },
  },
});
const [command, ...names] = positionals;

const commands: Readonly<Record<string, () => Promise<void>>> = {
  verify: async () => {
    const tasks = (names.length > 0 ? names : taskNames).map(taskNamed);
    const problems: string[] = [];
    for (const base of new Set<Base>(tasks.map((task) => task.base))) {
      const grader = graderOf(base);
      for (const task of tasks.filter((each) => each.base === base)) {
        // biome-ignore lint/performance/noAwaitInLoops: the grader takes one package at a time.
        const found = await problemsOf(task, grader);
        tell(found.length === 0 ? `✓ ${task.name}` : found.join('\n'));
        problems.push(...found);
      }
      grader.close();
    }
    process.exitCode = problems.length > 0 ? 1 : 0;
  },
  run: async () => {
    const label = required('label');
    await runBenchmark(
      {
        label,
        models: listed(values.models, Object.keys(models) as (keyof typeof models)[]).map((name) =>
          models[name](),
        ),
        setups: listed(required('setups'), setupNames),
        tasks: taskSets[values.tasks] ?? values.tasks.split(','),
        samples: Number(values.samples),
        width: Number(values.width),
      },
      tell,
    );
    tell(`Spent or booked so far: ${dollarsOf(ledger.total())} of ${dollarsOf(spendingCap)}.`);
  },
  report: async () => {
    const path = join(benchRoot, 'reports', `${required('out')}.md`);
    writeFileSync(path, reportOf(names.flatMap(attemptsKept), ledger.total()));
    tell(path);
    await Promise.resolve();
  },
};

const chosen = commands[command ?? ''];
if (chosen === undefined) {
  throw new Error(`Usage: npm run skill-bench -- ${Object.keys(commands).join(' | ')}`);
}
await chosen();

function tell(line: string): void {
  process.stdout.write(`${line}\n`);
}

function required(option: 'label' | 'setups' | 'out'): string {
  const value = values[option];
  if (value === undefined) {
    throw new Error(`'${command}' needs --${option}.`);
  }
  return value;
}

/** The names of `known` that `text` lists, separated by commas. */
function listed<Name extends string>(text: string, known: readonly Name[]): readonly Name[] {
  return text.split(',').map((name) => {
    const found = known.find((each) => each === name);
    if (found === undefined) {
      throw new Error(`'${name}' is none of ${known.join(', ')}.`);
    }
    return found;
  });
}

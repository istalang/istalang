/**
 * Starting a program's function by the key a host names it by (§17.3): the start entry a Definition
 * lists for it (definition/tables/index.ts), which decodes its arguments, runs it and encodes its
 * outcome, so a host gives JSON and gets JSON.
 *
 * - With no key, a host starts `main`'s start, which a program built only for tests lacks. A key
 *   given as undefined is no key left out: a host read it from somewhere that lacks it, as a build
 *   without the function, and `main` would answer a question nobody asked, so it is refused
 *   (`functionNamed`), here for every entry that starts a function.
 * - A start taking another number of arguments than the host gives is refused before anything
 *   runs, as is a key the program lists nothing under, and one asked to run where it doesn't: ista
 *   code only in a context, anything else only as a run of its own (§17.3).
 * - A host's JSON becomes the json module's `Json` here, the one place it enters; JSON a value
 *   can't hold is refused. So is an outcome's `Json` that JSON can't hold, such as one nesting too
 *   deep, as the start ends.
 */

import type { RunTables } from '../../../definition/run/run-tables.ts';
import { JsonError, jsonOfPlain, jsonTypeOf } from '../../../definition/values/json-values.ts';
import type { Value } from '../../../definition/values/values.ts';
import { Refusal } from '../../refusal.ts';
import { outcomeJson } from '../instances/answering.ts';

type Startable = Pick<RunTables, 'starts' | 'purpose'>;

type Start = RunTables['starts'][number];

/**
 * The key `request` names its function by: none where it leaves `function` out, which asks for
 * `main`; refused where it gives one that is undefined (the banner).
 */
export function functionNamed(request: {
  readonly function?: string | undefined;
}): string | undefined {
  if ('function' in request && request.function === undefined) {
    throw new Refusal(
      'notStartable',
      "A start's 'function' is undefined, which names no function of the program. Leave it out to start 'main'.",
    );
  }
  return request.function;
}

/**
 * The start of the function `key` names, or `main`'s, which `runs` where asked; refused when it
 * runs elsewhere or `count` doesn't fit.
 */
export function startOf(
  program: Startable,
  key: string | undefined,
  { count, runs }: { readonly count: number; readonly runs: Start['runs'] },
): Start {
  const named = key ?? (program.purpose.kind === 'program' ? program.purpose.main : undefined);
  const start = program.starts.find((each) => each.key === named);
  const what = key === undefined ? "'main'" : `'${key}'`;
  if (start === undefined) {
    throw new Refusal('notStartable', `The program has no ${what} a host can start.`);
  }
  if (start.runs !== runs) {
    const where =
      start.runs === 'context'
        ? 'is ista code, which a host calls into a context'
        : 'runs as a run of its own, never in a context';
    throw new Refusal('notStartable', `${what} ${where}.`);
  }
  if (start.arity !== count) {
    throw new Refusal('notStartable', `${what} takes ${start.arity} arguments, not ${count}.`);
  }
  return start;
}

/** A host's JSON as a `Json` value; refused when it holds what JSON can't. */
export function jsonIn(program: Pick<RunTables, 'types'>, json: unknown): Value {
  try {
    return jsonOfPlain(json, jsonTypeOf(program.types));
  } catch (error) {
    if (error instanceof JsonError) {
      throw refused('unfitJson', error);
    }
    throw error;
  }
}

/**
 * `outcome`, a start's encoded `Json`, as its host reads it, converted as an instance's is
 * (`outcomeJson`); refused when JSON can't hold it.
 */
export function jsonOut(program: Pick<RunTables, 'types'>, outcome: Value): unknown {
  return outcomeJson(program, outcome, (error) => refused('noJsonForm', error));
}

/** The refusal, for `reason`, of what JSON can't hold, `error` saying why. */
function refused(reason: 'unfitJson' | 'noJsonForm', error: JsonError): Refusal {
  return new Refusal(reason, error.message, { cause: error });
}

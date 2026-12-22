/**
 * Checks and tests packages through a worker process (worker.ts), one at a time, stopping one that
 * takes too long: a program that never ends is an answer like any other, and a wrong one.
 *
 * A worker that was stopped, or that ended by itself (out of memory, say), is started again for the
 * next package, so one bad answer costs its own time alone.
 */

import { type ChildProcess, fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { type Base, baseFolder, benchRoot } from '../tasks.ts';
import type { Checked, Request, Response, Tested } from './protocol.ts';

/** Why the worker gave no answer. */
export interface Stopped {
  readonly kind: 'stopped';
  readonly why: string;
}

export interface Grader {
  readonly check: (folder: string) => Promise<Checked | Stopped>;
  readonly test: (folder: string, modules: readonly string[]) => Promise<Tested | Stopped>;
  readonly close: () => void;
}

interface GraderLimits {
  /** How long the worker may take to check the base, in milliseconds. */
  readonly start: number;
  /** How long one package may take. */
  readonly request: number;
}

const second = 1000;

/** Several times what each takes on a machine at rest, since a busy one is several times slower. */
const defaultLimits: GraderLimits = { start: 900_000, request: 300_000 };

const worker = fileURLToPath(import.meta.resolve('./worker.ts'));
const istaText = new URL('../ista-text-hook.ts', `file://${benchRoot}/`).href;
const repositoryRoot = fileURLToPath(new URL('../../', `file://${benchRoot}/`));

/** A grader of packages laid over `base`. */
export function graderOf(base: Base, limits: GraderLimits = defaultLimits): Grader {
  let running: Promise<ChildProcess> | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  let child: ChildProcess | undefined;
  let closed = false;

  const started = async (): Promise<ChildProcess> => {
    child = fork(worker, [baseFolder(base)], {
      cwd: repositoryRoot,
      execArgv: ['--import', istaText, '--max-old-space-size=8192'],
    });
    const ready = await replyOf(child, limits.start);
    if (ready.kind === 'stopped') {
      throw new Error(`The grader's worker for '${base}' didn't start: ${ready.why}.`);
    }
    return child;
  };

  const ask = async (request: Request): Promise<Response | Stopped> => {
    if (closed) {
      throw new Error('The grader is closed.');
    }
    running ??= started();
    const process = await running;
    const reply = replyOf(process, limits.request);
    process.send(request);
    const response = await reply;
    if (response.kind === 'stopped') {
      running = undefined;
    }
    return response;
  };

  /** `ask`, once every request before it is answered. */
  const inTurn = (request: Request): Promise<Response | Stopped> => {
    const answer = queue.then(() => ask(request));
    queue = answer.catch(() => undefined);
    return answer;
  };

  return {
    check: async (folder) => {
      const response = await inTurn({ kind: 'check', folder });
      return response.kind === 'checked' ? response : stoppedBy(response);
    },
    test: async (folder, modules) => {
      const response = await inTurn({ kind: 'test', folder, modules });
      return response.kind === 'tested' ? response.tested : stoppedBy(response);
    },
    close: () => {
      closed = true;
      child?.kill();
    },
  };
}

function stoppedBy(response: Response | Stopped): Stopped {
  if (response.kind !== 'stopped') {
    throw new Error(`The worker answered another question, with '${response.kind}'.`);
  }
  return response;
}

/** The next thing `child` says, or that it ended, or was stopped after `limit` milliseconds. */
function replyOf(child: ChildProcess, limit: number): Promise<Response | Stopped> {
  return new Promise((resolve) => {
    const settle = (reply: Response | Stopped) => {
      clearTimeout(timer);
      child.off('message', settle);
      child.off('exit', ended);
      resolve(reply);
    };
    const ended = () => settle({ kind: 'stopped', why: 'it ran out of memory or crashed' });
    const timer = setTimeout(() => {
      child.off('exit', ended);
      child.kill('SIGKILL');
      settle({ kind: 'stopped', why: `it was still running after ${limit / second} s` });
    }, limit);
    child.on('message', settle);
    child.on('exit', ended);
  });
}

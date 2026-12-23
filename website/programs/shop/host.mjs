/**
 * A host for any built program: it calls functions in instances, one activation of an instance at a
 * time, and wakes each when its timer is due or an instance it waits for has ended.
 */

// part: runtime
import { randomBytes, randomUUID } from 'node:crypto';
import { realTime } from 'ista/clock';
import { createRuntime } from 'ista/runtime';
import { stdNatives } from 'ista/stdlib';

export class Host {
  #runtime;
  #newest;
  #externs;
  #store;
  #report;

  /** `programs` are the built ones, the newest last, which takes the new work. */
  constructor({ programs, externs, store, report }) {
    this.#runtime = createRuntime({
      natives: stdNatives,
      clock: realTime,
      seed: randomBytes(32),
      store,
    });
    this.#newest = programs.map((program) => this.#runtime.deploy(program.compiled)).at(-1);
    this.#externs = externs;
    this.#store = store;
    this.#report = report;
  }
  // end

  // part: activate
  async #activate(name, call) {
    const program = this.has(name) ? this.#runtime.programOf(name) : this.#newest;
    const ran = await program.activate(name, { externs: this.#externs, call });
    this.#report.logs(ran.logs);
    for (const each of ran.ended) {
      this.#reportFrozen(each);
    }
    for (const each of [name, ...ran.spawned]) {
      this.#planWake(each);
    }
    for (const [each, awaited] of this.#awaited) {
      if (awaited.some((other) => ran.ended.includes(other))) {
        this.#wake(each);
      }
    }
    return ran;
  }
  // end

  // part: turns
  #turns = new Map();

  /** Runs `work` once the work before it on the same instance is done. */
  #inTurn(name, work) {
    const ran = (this.#turns.get(name) ?? Promise.resolve()).then(work);
    const done = ran.catch(() => undefined);
    this.#turns.set(name, done);
    done.then(() => this.#turns.get(name) === done && this.#turns.delete(name));
    return ran;
  }
  // end

  // part: wake
  #timers = new Map();
  #awaited = new Map();

  #planWake(name) {
    this.#timers.get(name)?.abort();
    this.#awaited.delete(name);
    const { state } = this.where(name);
    if (state.kind === 'waiting') {
      this.#awaited.set(name, state.watching);
      if (state.watching.some((other) => this.#hasEnded(other))) {
        this.#wake(name);
      } else if (state.until !== undefined) {
        this.#wakeAt(name, state.until);
      }
    }
  }

  /** Whether it ended already, maybe while the one that waits for it was running. */
  #hasEnded(name) {
    return (
      this.has(name) && ['finished', 'panicked', 'terminated'].includes(this.where(name).state.kind)
    );
  }

  #wakeAt(name, time) {
    const timer = new AbortController();
    this.#timers.set(name, timer);
    realTime.until(time, timer.signal).then(() => timer.signal.aborted || this.#wake(name));
  }

  #wake(name) {
    this.#inTurn(name, () => this.#activate(name)).catch((error) => {
      this.#report.failed(name, error);
      this.#wakeAt(name, realTime.now() + 60_000n);
    });
  }
  // end

  // part: resume
  /** Wakes what the store left waiting, when the process starts, and tells of what is frozen. */
  resume() {
    for (const name of this.#store.instances()) {
      this.#reportFrozen(name);
      if (this.where(name).waitingAt.length > 0) {
        this.#wake(name);
      }
    }
  }
  // end

  // part: call
  has(name) {
    return this.#store.readSnapshot(name) !== undefined;
  }

  /** Starts a function in a new instance, unless that instance is there already. */
  begin(name, start, given = []) {
    return this.#inTurn(name, async () => {
      if (!this.has(name)) {
        await this.#activate(name, { id: 'begin', start, arguments: given, create: true });
      }
    });
  }

  /** Calls a function in an instance; its answer, or undefined while it still runs. */
  async call(name, start, given = []) {
    const id = randomUUID();
    const { answers } = await this.#inTurn(name, () =>
      this.#activate(name, { id, start, arguments: given }),
    );
    return answers.find(({ call }) => call === id);
  }
  // end

  // part: look
  where(name) {
    return this.#runtime.inspect(name);
  }

  #reportFrozen(name) {
    const { state } = this.where(name);
    if (state.kind === 'panicked') {
      this.#report.frozen(name, state);
    }
  }

  frozen() {
    return this.#store
      .instances()
      .map((name) => ({ name, ...this.where(name) }))
      .filter(({ state }) => state.kind === 'panicked');
  }
  // end

  // part: recover
  retry(name) {
    return this.#recover(name, this.#runtime.retry);
  }

  end(name) {
    return this.#recover(name, this.#runtime.terminate);
  }

  /** Afterwards it runs on like any other: the jobs it asked for, its timers. */
  #recover(name, how) {
    return this.#inTurn(name, async () => {
      const { state, logs, spawned } = await how(name, { externs: this.#externs });
      this.#report.logs(logs);
      for (const each of spawned) {
        this.#wake(each);
      }
      return state.kind === 'waiting' ? (await this.#activate(name)).state : state;
    });
  }
  // end

  // part: versions
  /** How many instances still run each version of the program, by its hash. */
  versions() {
    const counts = {};
    for (const name of this.#store.instances()) {
      const { state, waitingAt } = this.where(name);
      if (waitingAt.length > 0 || state.kind === 'panicked') {
        const { hash } = this.#runtime.programOf(name);
        counts[hash] = (counts[hash] ?? 0) + 1;
      }
    }
    return counts;
  }
  // end
}

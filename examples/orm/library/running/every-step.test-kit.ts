/**
 * A write from ista code interrupted at every step it asks of its database, before the step happens and after it, on any
 * driver's (design.md §5). How many steps there are is found by going on until none is left to interrupt.
 */

import { setTimeout as delay } from 'node:timers/promises';
import { beforeEach, describe, expect, it } from 'vitest';
import { ManualClock } from '../../../../src/runtime/clock.ts';
import { startToEnd } from '../../../../src/runtime/runtime.test-kit.ts';
import type { Driver } from '../host/driver.ts';
import {
  type Interruption,
  lost,
  once,
  type Step,
  type Unreliable,
  unreliable,
} from '../host/unreliable.test-kit.ts';
import { gives, runtimeOver, startOf } from '../library.test-kit.ts';
import { err, ok, storedIn, usersProgram } from './users.test-kit.ts';

const program = usersProgram(`
from '/std/time' import * as time

ista async fn _signUp(email: String) -> Result<User?, DbError>:
  await db.first(insert(into: users, row: struct{email}))
live async fn signUp(email: String) -> Result<User?, DbError>:
  await runtime.run(email) _signUp(email)

# The write of one key, by whichever of several processes comes to it.
live async fn keyed(email: String) -> Result<User?, DbError>:
  while true:
    match await attempt(db, email) { await _inserted(it, email) }:
      case Settled(result): return result
      case Unsettled(...): ()

# Whether it stopped waiting for its write.
ista async fn _raced(email: String) -> Bool:
  const write = db.first(insert(into: users, row: struct{email}))
  await select:
    case write as _: false
    case time.delay(1s): true
live async fn raced(email: String) -> Bool: await runtime.run(email) _raced(email)

enum End { Fails, Panics }
ista async fn _ending(email: String, how: End) -> Result<Unit, DbError>:
  await db.transaction {
    (await it.run(insert(into: users, row: struct{email})))?
    match how:
      case Fails: Err(DbError.Invalid("mine"))
      case Panics: panic("mine")
  }
live async fn ending(email: String, how: End) -> Result<Unit, DbError>: await runtime.run(email) _ending(email, how)

ista async fn _read() -> Result<User?, DbError>: await db.first(query(from: users))
live async fn read() -> Result<User?, DbError>: await runtime.run(runtime.id()) _read()
`);

/** A database a test shares between drivers. */
interface TestedDatabase {
  readonly name: string;
  /** Gives drivers of one new database, each as another process has its own, closed with the test. */
  readonly drivers: () => Promise<() => Driver>;
}

const sides = ['before', 'after'] as const;

/** The steps of a write whose first statement takes its key and whose last saves its result. */
const writeSteps = ['connect', 'begin', 'execute', 'execute', 'execute', 'commit'];

/** The calls whose steps a write waits for: letting its connection go is no one's to wait for. */
const isWaitedFor = ({ call }: Step) => call !== 'release';

/** Declares the tests of a write interrupted, on a database. */
export function testEveryStep({ name, drivers }: TestedDatabase): void {
  let another: () => Driver;
  let driver: Unreliable;
  const testOver = (over: Driver, clock = new ManualClock()) => runtimeOver(over, { clock });
  const stored = async () => await storedIn(testOver(another()), program);
  const storedAs = async (email: string) => (await stored()).filter((each) => each.email === email);

  beforeEach(async () => {
    another = await drivers();
    driver = unreliable(another());
    await gives(testOver(driver), program, 'create');
  });

  /**
   * Runs a write once for each step it waits for, `interrupted` saying what interrupts it there and how it is run, each
   * with an email of its own; the calls those steps were.
   */
  const throughEveryStep = async (
    when: Interruption['when'],
    interrupted: (email: string) => {
      readonly by: (step: Step) => unknown;
      readonly run: () => Promise<void>;
    },
  ): Promise<readonly string[]> => {
    const from = async (at: number): Promise<readonly string[]> => {
      const { by, run } = interrupted(`${when}-${at}@x`);
      const calls: string[] = [];
      const wanted = driver.steps + at;
      driver.interrupt = (step) => {
        if (step.at !== wanted || !isWaitedFor(step)) {
          return;
        }
        calls.push(step.call);
        return { when, by: () => by(step) };
      };
      await run();
      driver.interrupt = undefined;
      return calls.length === 0 ? [] : [...calls, ...(await from(at + 1))];
    };
    return await from(1);
  };

  describe.each(sides)(`a write from ista code on ${name}, interrupted %s each step`, (when) => {
    it('by its connection lost and the database then down, happens once and gives its result', async () => {
      const calls = await throughEveryStep(when, (email) => ({
        by: ({ call }) => {
          driver.refuse = 2;
          throw lost(call === 'commit' ? 'uncertain' : 'unavailable');
        },
        run: async () => {
          const result = await gives(testOver(driver), program, 'signUp', {
            arguments: [email],
            crashEveryAwait: true,
          });
          expect([result]).toEqual((await storedAs(email)).map(ok));
        },
      }));
      expect(calls).toEqual(writeSteps);
    });

    it.each(['its own process', 'another'])(
      'while the same write runs in %s, happens once and gives both its result',
      async (where) => {
        const calls = await throughEveryStep(when, (email) => {
          const held = holding();
          return {
            by: held.by,
            run: async () => {
              const first = gives(testOver(driver), program, 'keyed', { arguments: [email] });
              await Promise.race([held.reached, first]);
              const over = where === 'another' ? another() : driver;
              const second = gives(testOver(over), program, 'keyed', { arguments: [email] });
              // The second comes as far as it can while the first is held: to its end, or to waiting for it.
              await Promise.race([second, delay(moment)]);
              held.goOn();
              const results = [await first, await second];
              expect(results).toEqual([results[0], results[0]]);
              expect(results.slice(1)).toEqual((await storedAs(email)).map(ok));
            },
          };
        });
        expect(calls).toEqual(writeSteps);
      },
    );

    it('and waited for no more, lets its connection go, having written only if it committed', async () => {
      const calls = await throughEveryStep(when, (email) => {
        const held = holding();
        let hadCommitted = false;
        return {
          by: ({ call }) => {
            hadCommitted = when === 'after' && call === 'commit';
            return held.by();
          },
          run: async () => {
            const test = testOver(driver, new ClockFrom(held.reached));
            const gaveUp = await gives(test, program, 'raced', { arguments: [email] });
            held.goOn();
            await expect.poll(() => driver.held).toBe(0);
            expect(await storedAs(email)).toHaveLength(hadCommitted || gaveUp === false ? 1 : 0);
          },
        };
      });
      expect(calls).toEqual(writeSteps);
    });
  });

  describe(`a transaction of ista code on ${name}`, () => {
    it('waited for no more while it waits for another, writes nothing and gives up its place', async () => {
      const held = holding();
      driver.interrupt = once((step) => step.call === 'commit', { when: 'before', by: held.by });
      const first = gives(testOver(driver), program, 'keyed', { arguments: ['ada@x'] });
      await held.reached;
      // The second is behind the first: for its turn to write, or for the email the first one took.
      const begun = Promise.withResolvers<void>();
      driver.interrupt = ({ call }) => {
        if (call === 'begin') {
          begun.resolve();
        }
        return;
      };
      const waiting = testOver(driver, new ClockFrom(begun.promise));
      expect(await gives(waiting, program, 'raced', { arguments: ['ada@x'] })).toBe(true);
      held.goOn();
      const [ada] = await stored();
      expect(await first).toEqual(ok(ada));
      await expect.poll(() => driver.held).toBe(0);
      await gives(testOver(driver), program, 'signUp', { arguments: ['bo@x'] });
      expect((await stored()).map(({ email }) => email)).toEqual(['ada@x', 'bo@x']);
    });

    it.each([
      { how: 'Fails', kind: 'finished' },
      { how: 'Panics', kind: 'panicked' },
    ])('that $how writes nothing, and stands in no way of the next', async ({ how, kind }) => {
      const ended = await startToEnd(testOver(driver), program, {
        function: startOf(program, 'ending'),
        arguments: ['ada@x', { _type: how }],
      });
      expect(ended.kind).toBe(kind);
      await expect.poll(() => driver.held).toBe(0);
      expect(await stored()).toEqual([]);
      // On a driver taking one writer at a time, it is the next's turn.
      await gives(testOver(driver), program, 'signUp', { arguments: ['ada@x'] });
      expect(await stored()).toHaveLength(1);
    });
  });

  describe(`a read from ista code on ${name}`, () => {
    it.each([{ call: 'connect' }, { call: 'execute' }])(
      'whose connection is lost at its $call is an error at once',
      async ({ call }) => {
        const { asked } = driver;
        driver.interrupt = once((step) => step.call === call, {
          when: 'before',
          by: () => {
            throw lost('unavailable');
          },
        });
        expect(await gives(testOver(driver), program, 'read')).toEqual(
          err({ _type: 'Unavailable', message: 'The connection was lost.' }),
        );
        expect(driver.asked).toBe(asked + 1);
        await expect.poll(() => driver.held).toBe(0);
      },
    );
  });
}

/** How long the second of two writes is given to come as far as it can, in milliseconds. */
const moment = 50;

/** Holds a step where it is until told to go on. */
function holding() {
  const reached = Promise.withResolvers<void>();
  const goingOn = Promise.withResolvers<void>();
  return {
    by: () => {
      reached.resolve();
      return goingOn.promise;
    },
    reached: reached.promise,
    goOn: () => goingOn.resolve(),
  };
}

/** A clock standing still until `started` settles. */
class ClockFrom extends ManualClock {
  readonly #started: Promise<unknown>;

  constructor(started: Promise<unknown>) {
    super();
    this.#started = started;
  }

  override readonly until = async (at: bigint): Promise<void> => {
    await this.#started;
    this.set(at);
  };
}

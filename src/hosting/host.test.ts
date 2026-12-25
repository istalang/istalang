/**
 * The host's loop (host.ts): an instance begun once and called by name; woken for its timer, for
 * the end of one it awaits, and for an end that came while its job ran; activations of one
 * instance, or of one group, taking turns; a failed wake tried again; a process started again over
 * the store; and an instance no deployed program can read, told of and left out of the others'
 * way.
 */

import { describe, expect, it } from 'vitest';
import { ManualClock } from '../runtime/clock.ts';
import type { HostExterns } from '../runtime/host/boundary/host-natives.ts';
import { type Built, built } from '../runtime/host/programs/translation/translation.test-kit.ts';
import { testSeed } from '../runtime/runtime.test-kit.ts';
import { type InstanceStore, memoryStore } from '../runtime/store.ts';
import { Host, type HostOptions } from './host.ts';

/** Instances waiting for timers, for instances they spawned and for jobs, saying what they do. */
const family = built(
  "from '/std/time' import * as time",
  'extern fn say(text: String)',
  'extern live async fn slow()',
  'ista async fn child(n: Int) -> Int:',
  '  await time.delay(50ms)',
  '  if n == 2: panic("two")',
  '  n * 10',
  'ista async fn parent():',
  '  const both = [spawn child(1), spawn child(2)]',
  '  for each in both:',
  '    match await each.result():',
  '      case Ok(n): say(n.toString())',
  '      case Err(error): say(error.message)',
  'ista async fn steps() -> Int:',
  '  await time.delay(20ms)',
  '  say("step 1")',
  '  await time.delay(20ms)',
  '  say("step 2")',
  '  2',
  '# It starts to wait for its child in the activation the child ends beside.',
  'ista async fn late():',
  '  const stepping = spawn steps()',
  '  await time.delay(10ms)',
  '  const ending = stepping.result()',
  '  await runtime.delegate slow()',
  '  _ = await ending',
  '  say("late")',
  'ista const answers = Inbox.create<String>()',
  'ista async fn asked() -> String:',
  '  const answer = await answers.receive()',
  '  say("answered " + answer)',
  '  answer',
  'ista async fn answer(text: String) -> Int:',
  '  answers.send(text)',
  '  await runtime.delegate slow()',
  '  text.length()',
);

const key = (start: string) => `/pkg/main.${start}`;

const downWake = /^late failed: .*down$/u;

/** A host of `programs` on a manual clock, whose timers so are due at once, and what it heard. */
function hosting(
  programs: readonly Built[],
  given: Partial<HostOptions> & { readonly slow?: () => Promise<void> } = {},
) {
  const said: string[] = [];
  const heard: string[] = [];
  const { slow = () => Promise.resolve(), ...options } = given;
  const externs: HostExterns = {
    [key('say(String)')]: (text: string) => {
      said.push(text);
    },
    [key('slow()')]: slow,
  };
  const host = new Host({
    programs,
    externs,
    store: memoryStore(),
    clock: new ManualClock(),
    seed: testSeed,
    report: {
      frozen: (instance, panic) => heard.push(`${instance} froze: ${panic.message}`),
      failed: (instance, error) => heard.push(`${instance} failed: ${String(error)}`),
      refused: (instance) => heard.push(`${instance} refused`),
    },
    ...options,
  });
  return { host, said, heard };
}

/** A promise and what settles it. */
function pending() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

describe('a host', () => {
  it('begins an instance once, and answers a call into it', async () => {
    const { host, said } = hosting([family]);
    await host.begin('case', key('asked()'));
    await host.begin('case', key('asked()'));
    expect(await host.call('case', key('answer(String)'), ['yes'])).toMatchObject({
      kind: 'returned',
      value: 3n,
    });
    await host.idle();
    expect(said).toEqual(['answered yes']);
    expect(host.where('case').state.kind).toBe('waiting');
  });

  it('begins an instance once when asked twice at once', async () => {
    const { host, said } = hosting([family]);
    await Promise.all([host.begin('case', key('asked()')), host.begin('case', key('asked()'))]);
    await host.call('case', key('answer(String)'), ['yes']);
    await host.idle();
    expect(said).toEqual(['answered yes']);
    expect(host.where('case').waitingAt).toEqual([]);
  });

  it('refuses a call into an instance the store lacks', async () => {
    const { host } = hosting([family]);
    await expect(host.call('none', key('answer(String)'), ['yes'])).rejects.toMatchObject({
      reason: 'unknownInstance',
    });
    expect(host.has('none')).toBe(false);
  });

  it('wakes an instance for its timer and for the end of one it awaits, telling of a freeze', async () => {
    const { host, said, heard } = hosting([family]);
    await host.begin('family', key('parent()'));
    expect(said).toEqual([]);
    await host.idle();
    expect(said).toEqual(['10', 'two']);
    expect(heard).toEqual(['family/2 froze: two']);
    expect(host.frozen()).toMatchObject([{ name: 'family/2', state: { message: 'two' } }]);
  });

  it('wakes an instance for an end that came while its job ran', async () => {
    const job = pending();
    const { host, said } = hosting([family], { slow: () => job.promise });
    await host.begin('late', key('late()'));
    // Its child takes both steps while the job of the one awaiting it runs.
    await expect.poll(() => said).toEqual(['step 1', 'step 2']);
    job.resolve();
    await host.idle();
    expect(said).toEqual(['step 1', 'step 2', 'late']);
  });

  it('runs the activations of one instance in turn, and of others beside them', async () => {
    const jobs = [pending(), pending(), pending()];
    const waiting = [...jobs];
    let running = 0;
    const most = { beside: 0 };
    const slow = async () => {
      running += 1;
      most.beside = Math.max(most.beside, running);
      await waiting.shift()?.promise;
      running -= 1;
    };
    const { host } = hosting([family], { slow });
    await Promise.all(['a', 'b'].map((each) => host.begin(each, key('asked()'))));
    const answers = Promise.all([
      host.call('a', key('answer(String)'), ['first']),
      host.call('a', key('answer(String)'), ['second']),
      host.call('b', key('answer(String)'), ['third']),
    ]);
    await expect.poll(() => running).toBe(2);
    for (const each of jobs) {
      each.resolve();
    }
    expect((await answers).map((each) => each?.kind)).toEqual(['returned', 'returned', 'returned']);
    expect(most.beside).toBe(2);
  });

  it('runs the activations of one group in turn', async () => {
    let running = 0;
    const most = { beside: 0 };
    const slow = async () => {
      running += 1;
      most.beside = Math.max(most.beside, running);
      await Promise.resolve();
      running -= 1;
    };
    const { host } = hosting([family], { slow, turnOf: () => 'all' });
    await Promise.all(['a', 'b'].map((each) => host.begin(each, key('asked()'))));
    await Promise.all(['a', 'b'].map((each) => host.call(each, key('answer(String)'), ['x'])));
    expect(most.beside).toBe(1);
  });

  it('tries a failed wake again, unless told never to', async () => {
    const failing = (retryAfter: HostOptions['retryAfter']) => {
      let left = 1;
      const slow = () => {
        left -= 1;
        return left < 0 ? Promise.resolve() : Promise.reject(new Error('down'));
      };
      return hosting([family], { slow, ...(retryAfter === undefined ? {} : { retryAfter }) });
    };
    const retried = failing(undefined);
    await retried.host.begin('late', key('late()'));
    await retried.host.idle();
    expect(retried.heard).toEqual([expect.stringMatching(downWake)]);
    expect(retried.said).toEqual(['step 1', 'step 2', 'late']);

    const left = failing('never');
    await left.host.begin('late', key('late()'));
    await left.host.idle();
    expect(left.heard).toEqual([expect.stringMatching(downWake)]);
    expect(left.said).toEqual(['step 1', 'step 2']);
  });

  it('goes on with what a store was left with, once resumed', async () => {
    const store = memoryStore();
    const job = pending();
    const first = hosting([family], { store, slow: () => job.promise });
    await first.host.begin('family', key('parent()'));
    await first.host.idle();
    first.host.begin('late', key('late()')).catch(() => undefined);
    await expect.poll(() => first.said).toEqual(['10', 'two', 'step 1', 'step 2']);

    // The first host's process is gone with its job; the next one's runs it again.
    const second = hosting([family], { store });
    second.host.resume();
    await second.host.idle();
    expect(second.said).toEqual(['late']);
    expect(second.heard).toEqual(['family/2 froze: two']);
  });

  it('retries and ends a frozen instance', async () => {
    const { host, said } = hosting([family]);
    await host.begin('family', key('parent()'));
    await host.idle();
    expect((await host.retry('family/2')).kind).toBe('panicked');
    expect((await host.end('family/2')).kind).toBe('terminated');
    expect(host.frozen()).toEqual([]);
    expect(said).toEqual(['10', 'two']);
  });

  it('answers a call into an ended instance as into a frozen one, told apart by where it stands', async () => {
    // What a server says of a payment to each (the shop's "is frozen" and "has ended") rests on it.
    const { host } = hosting([family]);
    await host.begin('family', key('parent()'));
    await host.idle();
    const call = () => host.call('family/2', key('answer(String)'), ['late']);
    expect(await call()).toMatchObject({ kind: 'panicked', message: 'two' });
    expect(host.where('family/2').state.kind).toBe('panicked');
    await host.end('family/2');
    expect(await call()).toMatchObject({ kind: 'panicked', message: 'two' });
    expect(host.where('family/2').state.kind).toBe('terminated');
    expect(host.versions()).toEqual({});
  });

  it('wakes no instance another host runs', async () => {
    const { host, said } = hosting([family], { elsewhere: (instance) => instance === 'family/1' });
    await host.begin('family', key('parent()'));
    await host.idle();
    expect(said).toEqual([]);
    expect(host.where('family/1').state.kind).toBe('waiting');
  });
});

describe('a host over a store it shares', () => {
  it('activates nothing another host runs as it resumes', async () => {
    const store = memoryStore();
    const first = hosting([family], { store, slow: () => new Promise(() => undefined) });
    first.host.begin('late', key('late()')).catch(() => undefined);
    await expect.poll(() => first.host.has('late')).toBe(true);
    const activated: string[] = [];
    const second = hosting([family], {
      store,
      elsewhere: () => true,
      ran: (instance) => activated.push(instance),
    });
    second.host.resume();
    await second.host.idle();
    expect(activated).toEqual([]);
  });

  it('tells of a row that is no snapshot, and runs the others', async () => {
    const store = memoryStore();
    store.writeSnapshots(new Map([['broken', 'not a snapshot']]));
    const { host, heard } = hosting([family], { store });
    host.resume();
    expect(heard).toEqual(['broken refused']);
    expect(host.frozen()).toMatchObject([{ name: 'broken', refused: expect.any(String) }]);
    expect(host.versions()).toEqual({});
    await host.begin('case', key('asked()'));
    expect(host.where('case').state.kind).toBe('waiting');
  });
});

describe('a host of several programs', () => {
  const waits = (answer: string): Built =>
    built(
      'extern fn say(text: String)',
      'ista const answers = Inbox.create<String>()',
      'ista async fn place():',
      `  say((await answers.receive()) + "${answer}")`,
      'ista fn deliver(text: String): answers.send(text)',
    );
  const [older, newer] = [waits(' in the older'), waits(' in the newer')];

  /** A store an order was left waiting in by `older`, and one finished. */
  async function left(): Promise<InstanceStore> {
    const store = memoryStore();
    const { host } = hosting([older], { store });
    await host.begin('order-1', key('place()'));
    await host.begin('order-2', key('place()'));
    await host.call('order-2', key('deliver(String)'), ['done']);
    return store;
  }

  it('runs each instance on the program that began it, and a new one on the newest', async () => {
    const { host, said } = hosting([older, newer], { store: await left() });
    await host.begin('order-3', key('place()'));
    expect(host.versions()).toEqual({
      [host.programs[0]?.hash ?? '']: 1,
      [host.programs[1]?.hash ?? '']: 1,
    });
    await host.call('order-1', key('deliver(String)'), ['paid']);
    await host.call('order-3', key('deliver(String)'), ['paid']);
    expect(said).toEqual(['paid in the older', 'paid in the newer']);
    expect(host.versions()).toEqual({});
  });

  it('begins a new instance on the program its activation names', async () => {
    const { host, said } = hosting([older, newer]);
    const [first] = host.programs;
    await host.activate('order-1', {
      call: { id: 'a', start: key('place()'), create: true },
      ...(first === undefined ? {} : { program: first }),
    });
    await host.call('order-1', key('deliver(String)'), ['paid']);
    expect(said).toEqual(['paid in the older']);
  });

  it('tells of an instance no program it runs can read, and runs the others', async () => {
    const store = await left();
    const olderHash = hosting([older]).host.programs[0]?.hash ?? '';
    const { host, heard } = hosting([newer], { store });
    host.resume();
    await host.idle();
    expect(heard).toEqual(['order-1 refused']);
    expect(host.frozen()).toMatchObject([
      { name: 'order-1', refused: expect.stringContaining('place') },
    ]);
    expect(host.versions()).toEqual({ [olderHash]: 1 });
    expect(() => host.where('order-1')).toThrow("can't stand for");
    await host.begin('order-3', key('place()'));
    expect(await host.call('order-3', key('deliver(String)'), ['paid'])).toMatchObject({
      kind: 'returned',
    });
  });
});

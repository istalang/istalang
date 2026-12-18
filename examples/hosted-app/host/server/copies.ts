/**
 * Running the server's program, and what reaches the copies of its views.
 *
 * - An activation runs one call in a context. Once it ends, what its externs recorded follows, in
 *   the order they recorded it: each copy begun takes its first snapshot, and each view placed for
 *   an Inbox gets its audience settled, its turn counted per audience.
 * - A batch of events to a copy is one activation of the copy's door; its reports, merged, are one
 *   reply.
 * - Pushes (new props, a view closing) reach every server copy of the view, then every listener,
 *   one after the other: what reaches a copy, in order, is part of what it draws.
 */

import { jsonText } from '../../appkit/renderer/json.ts';
import type { CallState, Event, Report } from '../wire.ts';
import type { Copy, Core } from './core.ts';
import { serverExterns } from './externs.ts';

/** The snapshot of `instance`, a copy begun in an activation that ended, so stored. */
function storedCopy(core: Core, instance: string): string {
  const snapshot = core.store.readSnapshot(instance);
  if (snapshot === undefined) {
    throw new Error(`The store holds no snapshot of the copy ${instance}.`);
  }
  return snapshot;
}

/** Runs `f` over `items`, each once the last has finished. */
async function inOrder<T>(items: Iterable<T>, f: (item: T) => Promise<void>): Promise<void> {
  for (const item of items) {
    // biome-ignore lint/performance/noAwaitInLoops: each item starts once the last has finished.
    await f(item);
  }
}

/** Settles the audience of each view just placed for an Inbox. */
export async function settlePlaced(core: Core): Promise<void> {
  const { state, rules } = core;
  await inOrder(state.placedNow.splice(0), async (view) => {
    const placed = state.placed.get(view);
    if (placed?.place._type !== 'Inbox') {
      return;
    }
    const audience = jsonText(placed.place.to);
    const turn = state.turns.get(audience) ?? 0;
    state.turns.set(audience, turn + 1);
    placed.settled = await rules.settle(placed.place.to, turn);
  });
}

/** The answer to one call of `start` over `args` in the context `ctx`, made unless `create` is off. */
export async function activate(
  core: Core,
  ctx: string,
  call: { readonly start: string; readonly args: readonly unknown[]; readonly create?: boolean },
): Promise<{ readonly state: CallState; readonly value?: unknown }> {
  const { world, program, state } = core;
  const id = `c${world.nextId()}`;
  const activation = await program.activate(ctx, {
    call: { id, start: call.start, arguments: call.args, create: call.create ?? false },
    externs: serverExterns(core),
    now: world.clock.now(),
  });
  for (const copy of state.begunNow.splice(0)) {
    copy.first = storedCopy(core, copy.instance);
  }
  await settlePlaced(core);
  const answer = activation.answers.find((each) => each.call === id);
  if (answer === undefined) {
    return { state: 'running' };
  }
  return answer.kind === 'returned'
    ? { state: answer.kind, value: answer.value }
    : { state: answer.kind };
}

/** The reports of one batch to a copy, as one. */
function merged(reports: readonly Report[]): Report {
  const patches = reports.flatMap((report) => report.patches);
  return {
    patches,
    needs: reports.at(-1)?.needs ?? [],
    answers: Object.assign({}, ...reports.map((report) => report.answers)),
    draft: Object.assign({}, ...reports.map((report) => report.draft)),
    pressed: reports.findLast((report) => report.pressed !== null)?.pressed ?? null,
  };
}

/** A batch of events to `copy`: what it reported, as one report. */
export async function feed(core: Core, copy: Copy, events: readonly Event[]): Promise<Report> {
  copy.reports = [];
  await activate(core, copy.instance, { start: core.world.build.doors.feed, args: [events] });
  return merged(copy.reports);
}

/** Hands what was pushed to every copy of its view on the server, then to every listener. */
export async function deliverPushes(core: Core): Promise<void> {
  const { state } = core;
  await inOrder(state.pushed.splice(0), async ({ view, push }) => {
    await inOrder(state.copies.get(view)?.values() ?? [], async (copy) => {
      await feed(core, copy, [push]);
    });
    await inOrder(state.listeners.get(view) ?? [], async (listener) => {
      await listener(push);
    });
  });
}

/**
 * What a view asks of the server (contract/views.ista `Call`), run for the person whose tab posted
 * it, never for anyone a view's state names: a view's state is untrusted, so every check is here or
 * in the target.
 *
 * - **Start** runs a slot the `app` value names, and nothing else: an action in a new context, which
 *   remembers who started it, or a query live, with the platform's externs; either only if the slot's
 *   `who` admits the person.
 * - **Deliver** reaches the context that placed the view, and only a placed view still shown that
 *   reaches the person: never a view's instance, which the server doesn't run. The context's door
 *   decides what the value means.
 */

import type { Call, Json, Outcome, PersonId } from '../contract.ts';
import { liveOutcome } from '../program/calls.ts';
import { refusingExterns } from '../program/world.ts';
import { refused } from '../seam.ts';
import { activate, type Core } from './running.ts';

/** Starts the action `run` over `arg` for `person` in a new context, which remembers who started it. */
async function startAction(core: Core, person: PersonId, run: string, arg: Json) {
  const ctx = `call-${core.world.nextId()}`;
  core.state.starters.set(ctx, person);
  const args = [core.platform.viewer(person), arg];
  return (await activate(core, ctx, { start: run, args, create: true })).outcome;
}

/** Starts the slot `run` over `arg` for `person`, if the app names it and its `who` admits them. */
async function startSlot(core: Core, person: PersonId, run: string, arg: Json): Promise<Outcome> {
  const { app } = core.world.build;
  const action = Object.values(app.actions).find((each) => each.run === run);
  const query = Object.values(app.queries).find((each) => each.run === run);
  const slot = action ?? query;
  if (slot === undefined) {
    return refused('No slot of the app starts it');
  }
  if (!(await core.platform.admits(slot.who, person))) {
    return refused('Not yours to start');
  }
  if (action !== undefined) {
    return startAction(core, person, run, arg);
  }
  const externs = { ...refusingExterns(core.world.build, 'A query'), ...core.platform.externs };
  const viewer = core.platform.viewer(person);
  return liveOutcome(core.world, run, [viewer, arg], externs);
}

async function deliver(core: Core, person: PersonId, view: string, value: Json): Promise<Outcome> {
  const placed = core.state.placed.get(view);
  if (placed === undefined || placed.released || !(await core.platform.reaches(view, person))) {
    return refused('No code you may reach awaits this view');
  }
  const by = core.platform.viewer(person).person;
  const done = await activate(core, placed.ctx, {
    start: core.world.build.app.views.door,
    args: [{ _type: 'Delivered', view, by, value }],
  });
  if (done.outcome._type !== 'Returned') {
    return done.outcome;
  }
  const { refused: why } = done.outcome.value as { readonly refused: string | null };
  return why === null ? { _type: 'Returned', value: null } : refused(why);
}

/**
 * `call`'s outcome, run for `person`: a slot that panics (the app's bug) is an outcome like any other;
 * a call that throws (the host's: the bridge, a platform extern) panicked too, so the post carrying it
 * still answers every call and keeps what it committed, its error reported here, once.
 */
export async function runCall(core: Core, person: PersonId, call: Call): Promise<Outcome> {
  try {
    return await (call._type === 'Start'
      ? startSlot(core, person, call.run, call.arg)
      : deliver(core, person, call.view, call.value));
  } catch (cause) {
    // A throw is a host bug (the bridge, a platform extern), not the app's: it is reported to the
    // server's composition root; the person hears only that the call failed.
    const target = call._type === 'Start' ? call.run : call.view;
    core.failed(new Error(`A call (${call._type} ${target}) for ${person} threw.`, { cause }));
    return { _type: 'Panicked' };
  }
}

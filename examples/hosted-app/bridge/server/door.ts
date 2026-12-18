/**
 * A post to a view: the server's one way in.
 *
 * - `open` begins the person's copy unless it has, and replies with the copy's first snapshot and
 *   the events that bring a tab's copy to now: new props, the person's draft, the first drawing's
 *   answers. A view the app placed opens for whom the platform says it reaches; any other is the
 *   platform's to open (seam.ts `opens`), in a context of its own keyed by the view.
 * - `events` go to the server's copy, the authority; a press it decided is carried out here: a
 *   response goes to the showing code's door, a call starts its own context for the person pressing.
 *   What either pushed is delivered once the post is done (index.ts).
 */

import { answerEvents } from '../copy-protocol.ts';
import { isoAt } from '../json.ts';
import { type ByType, byType } from '../variants.ts';
import type {
  Event,
  Json,
  Outcome,
  PersonId,
  PostBody,
  Pressed,
  Refused,
  Reply,
  ViewKey,
} from '../wire.ts';
import { activate, feed } from './copies.ts';
import { type Core, copyOf } from './core.ts';

const refused = (why: string): Refused => ({ _type: 'Refused', why });

/** Starts `run` over `arg` for `person` in a new context, which remembers who started it. */
export async function call(core: Core, person: PersonId, run: string, arg: Json) {
  const ctx = `case-${core.world.nextId()}`;
  core.state.starters.set(ctx, person);
  const args = [core.platform.viewer(person), arg];
  return await activate(core, ctx, { start: run, args, create: true });
}

/** Carries out a press the server's copy decided: what it did. */
const carriedOut = (
  core: Core,
  view: ViewKey,
  person: PersonId,
): ByType<Pressed, Promise<Outcome>> => ({
  Refused: (refusal) => Promise.resolve(refusal),
  Respond: async ({ value }) => {
    const placed = core.state.placed.get(view);
    if (placed === undefined) {
      return refused('No code awaits this view');
    }
    const at = isoAt(core.world.clock.now());
    const by = core.platform.viewer(person).person;
    const done = await activate(core, placed.ctx, {
      start: core.world.build.doors.deliver,
      args: [view, { _type: 'Respond', by, at, value }],
    });
    return { _type: 'Responded', value, taken: done.value === true };
  },
  Call: async ({ run, arg }) => {
    const done = await call(core, person, run, arg);
    return { _type: 'Called', run, arg, state: done.state };
  },
});

/** Opens `view` for `person`, their copy begun unless it has: the props it opens with, if new. */
async function opening(
  core: Core,
  view: ViewKey,
  person: PersonId,
): Promise<{ readonly props?: Json } | Refused> {
  const { platform, world } = core;
  const viewer = platform.viewer(person);
  const placed = core.state.placed.get(view);
  if (placed !== undefined) {
    if (!(await platform.reaches(view, person))) {
      return refused('not yours to open');
    }
    const open = { _type: 'Open', viewer };
    await activate(core, placed.ctx, { start: world.build.doors.deliver, args: [view, open] });
    return placed.props === undefined ? {} : { props: placed.props };
  }
  const opens = await platform.opens(view, person);
  if ('_type' in opens) {
    return opens;
  }
  const create = copyOf(core, view, person) === undefined;
  const began = await activate(core, view, {
    start: opens.start,
    args: [viewer, opens.props],
    create,
  });
  // A visit that began the copy began it with these props; a later one hands them to it.
  return began.value === true ? {} : { props: opens.props };
}

async function postOpen(core: Core, view: ViewKey, person: PersonId): Promise<Reply> {
  const opened = await opening(core, view, person);
  if ('_type' in opened) {
    return opened;
  }
  const copy = copyOf(core, view, person);
  // A view released before it was opened takes no copy.
  if (copy?.first === undefined) {
    return refused('the view is closed');
  }
  const props: Event[] =
    opened.props === undefined ? [] : [{ _type: 'Props', props: opened.props }];
  const report = await feed(core, copy, [
    ...props,
    copy.mounted ? { _type: 'Redraw' } : { _type: 'Mount' },
    { _type: 'Fetch' },
  ]);
  const draft = Object.entries(report.draft).map(
    ([key, value]): Event => ({ _type: 'Edit', key, path: '', value }),
  );
  return {
    _type: 'Opened',
    snapshot: copy.first,
    instance: copy.instance,
    events: [...props, { _type: 'Mount' }, ...draft, ...answerEvents(report.answers)],
  };
}

async function postEvents(
  core: Core,
  view: ViewKey,
  person: PersonId,
  events: readonly Event[],
): Promise<Reply> {
  const copy = copyOf(core, view, person);
  if (copy === undefined) {
    return refused('not open');
  }
  if (core.state.placed.get(view)?.closed === true) {
    return refused('the view is closed');
  }
  const report = await feed(core, copy, events);
  const { pressed } = report;
  const outcome = pressed && (await byType(carriedOut(core, view, person), pressed));
  return {
    _type: 'Answered',
    answers: report.answers,
    ...(outcome === null ? {} : { outcome }),
  };
}

/** A post by `person` to `view`. */
export const post = (
  core: Core,
  view: ViewKey,
  person: PersonId,
  body: PostBody,
): Promise<Reply> =>
  'open' in body ? postOpen(core, view, person) : postEvents(core, view, person, body.events);

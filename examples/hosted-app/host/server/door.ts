/**
 * A post to a view: the server's one way in.
 *
 * - `open` begins the person's copy unless it has, and replies with the copy's first snapshot and
 *   the events that bring a tab's copy to now: new props, the person's draft, the first drawing's
 *   answers. A page is opened in a context of its own per person, its props loaded live on each
 *   visit; a placed view only by whom it reaches: an Inbox view's audience, a chat view's starter.
 * - `events` go to the server's copy, the authority; a press it decided is carried out here: a
 *   response goes to the showing code's door, a call starts its own context for the person pressing.
 *   What either pushed is delivered once the post is done (index.ts).
 */

import { type ByType, byType } from '../../appkit/renderer/variants.ts';
import type { Event, Json, Outcome, PersonId, PostBody, Pressed, Reply, ViewKey } from '../wire.ts';
import { activate, feed } from './copies.ts';
import { type Core, copyOf, isoNow, type Placed } from './core.ts';
import { serverExterns } from './externs.ts';
import { type Member, viewerOf } from './people.ts';

type Refused = Extract<Reply, { readonly _type: 'Refused' }>;
const refused = (why: string): Refused => ({ _type: 'Refused', why });

/** The key of a page's view for one person. */
export const pageView = (page: string, person: PersonId): ViewKey => `page:${page}:${person}`;

/** Starts `run` over `arg` for `member` in a new context, whose chat is theirs. */
export async function call(core: Core, member: Member, run: string, arg: Json) {
  const ctx = `case-${core.world.nextId()}`;
  core.state.starters.set(ctx, member.person.id);
  return await activate(core, ctx, { start: run, args: [viewerOf(member), arg], create: true });
}

/** Whether a placed view is `member`'s to open. */
export async function reachesMember(core: Core, placed: Placed, member: Member): Promise<boolean> {
  if (placed.place._type === 'Here') {
    return core.state.starters.get(placed.ctx) === member.person.id;
  }
  return placed.settled !== undefined && (await core.rules.reaches(placed.settled, member));
}

/** Carries out a press the server's copy decided: what it did. */
const carriedOut = (
  core: Core,
  view: ViewKey,
  member: Member,
): ByType<Pressed, Promise<Outcome>> => ({
  Refused: (refusal) => Promise.resolve(refusal),
  Respond: async ({ value }) => {
    const placed = core.state.placed.get(view);
    if (placed === undefined) {
      return { _type: 'Refused', why: 'No code awaits this view' };
    }
    const respond = { _type: 'Respond', by: member.person, at: isoNow(core), value };
    const done = await activate(core, placed.ctx, {
      start: core.world.build.doors.deliver,
      args: [view, respond],
    });
    return { _type: 'Responded', value, taken: done.value === true };
  },
  Call: async ({ run, arg }) => {
    const done = await call(core, member, run, arg);
    return { _type: 'Called', run, arg, state: done.state };
  },
});

/** Opens a page for `member`: its props loaded, its copy begun on the first visit. */
async function openPage(core: Core, view: ViewKey, member: Member, page: string) {
  const { world } = core;
  const slot = world.build.app.pages[page];
  if (slot === undefined) {
    return refused('no such view');
  }
  if (!(await core.rules.admits(slot.who, member))) {
    return refused('not yours to open');
  }
  const loaded = await world.build.live.start({
    function: slot.load,
    arguments: [viewerOf(member)],
    externs: serverExterns(core),
    clock: world.clock,
    seed: world.seed,
  });
  if (loaded.kind !== 'finished') {
    throw new Error(`The page ${page} loaded ${loaded.kind}.`);
  }
  const props = JSON.parse(loaded.text) as Json;
  const create = copyOf(core, view, member.person.id) === undefined;
  const opened = await activate(core, view, {
    start: slot.open,
    args: [viewerOf(member), props],
    create,
  });
  // A visit that began the copy began it with these props; a later one hands them to it.
  return { props: opened.value === true ? undefined : props };
}

/** Opens a placed view for `member`, if it reaches them: their copy begun, unless it has. */
async function openPlaced(core: Core, view: ViewKey, member: Member) {
  const placed = core.state.placed.get(view);
  if (placed === undefined) {
    return refused('no such view');
  }
  if (!(await reachesMember(core, placed, member))) {
    return refused('not yours to open');
  }
  const open = { _type: 'Open', viewer: viewerOf(member) };
  await activate(core, placed.ctx, { start: core.world.build.doors.deliver, args: [view, open] });
  return { props: placed.props };
}

const pageOf = (view: ViewKey, member: Member): string | undefined => {
  const [kind, page, person] = view.split(':');
  return kind === 'page' && person === member.person.id ? page : undefined;
};

async function postOpen(core: Core, view: ViewKey, member: Member): Promise<Reply> {
  const page = pageOf(view, member);
  const opening = await (page === undefined
    ? openPlaced(core, view, member)
    : openPage(core, view, member, page));
  if ('_type' in opening) {
    return opening;
  }
  const copy = copyOf(core, view, member.person.id);
  // A view released before it was opened takes no copy.
  if (copy?.first === undefined) {
    return refused('the view is closed');
  }
  const props: Event[] =
    opening.props === undefined ? [] : [{ _type: 'Props', props: opening.props }];
  const report = await feed(core, copy, [
    ...props,
    copy.mounted ? { _type: 'Redraw' } : { _type: 'Mount' },
    { _type: 'Fetch' },
  ]);
  const draft = Object.entries(report.draft).map(
    ([key, value]): Event => ({ _type: 'Edit', key, path: '', value }),
  );
  const answers = Object.entries(report.answers).map(
    ([cached, value]): Event => ({ _type: 'Answer', cached, value }),
  );
  return {
    _type: 'Opened',
    snapshot: copy.first,
    instance: copy.instance,
    events: [...props, { _type: 'Mount' }, ...draft, ...answers],
  };
}

async function postEvents(
  core: Core,
  view: ViewKey,
  member: Member,
  events: readonly Event[],
): Promise<Reply> {
  const copy = copyOf(core, view, member.person.id);
  if (copy === undefined) {
    return refused('not open');
  }
  if (core.state.closed.has(view)) {
    return refused('the view is closed');
  }
  const report = await feed(core, copy, events);
  const { pressed } = report;
  const outcome = pressed && (await byType(carriedOut(core, view, member), pressed));
  return {
    _type: 'Answered',
    answers: report.answers,
    ...(outcome === null ? {} : { outcome }),
  };
}

/** A post by `member` to `view`. */
export const post = (core: Core, view: ViewKey, member: Member, body: PostBody): Promise<Reply> =>
  'open' in body ? postOpen(core, view, member) : postEvents(core, view, member, body.events);

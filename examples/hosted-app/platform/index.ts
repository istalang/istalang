/**
 * The mock platform, composed: an installation's people, its Inbox and chat, its pages, its table
 * store and its duties, implementing what the bridge needs of a platform (bridge/seam.ts) for one
 * app's build. A real platform replaces this folder; the bridge is unchanged.
 *
 * - A page opens for a person its `Who` admits, its props loaded live on each visit, its copy begun
 *   by its `open`, once (contract/app.ista `Page`).
 * - The externs it binds are the installation's data and the table store's, each by the part of its
 *   key that names it.
 */

import type { Json, PersonId } from '../bridge/contract.ts';
import { externKey, refusingExterns, startLive, type World } from '../bridge/program/world.ts';
import { type Platform, refused } from '../bridge/seam.ts';
import { rulesOf } from './app/rules.ts';
import { pageOf } from './app/slots.ts';
import { dutiesOf } from './duties.ts';
import { inboxOf } from './inbox.ts';
import { type Installation, viewerOf } from './installation.ts';
import { me } from './me.ts';
import { tableStore } from './store.ts';

export function createPlatform(world: World, installation: Installation) {
  const { build } = world;
  const { people } = installation;
  const { app } = build;
  const rules = rulesOf(world, installation);
  const inbox = inboxOf(rules);
  const duties = dutiesOf(world, rules, inbox);
  const store = tableStore(world);
  const externs = Object.fromEntries(
    Object.entries({ ...store.externs, ...installation.data }).map(([part, answer]) => [
      externKey(build, part),
      answer,
    ]),
  );
  const loadExterns = { ...refusingExterns(build, 'A page load'), ...externs };
  const seam: Platform = {
    viewer: (person) => viewerOf(people.memberOf(person)),
    opens: async (view, person) => {
      const member = people.memberOf(person);
      const slot = app.pages[pageOf(view, person) ?? ''];
      if (slot === undefined) {
        return refused('no such view');
      }
      if (!(await rules.admits(slot.who, member))) {
        return refused('not yours to open');
      }
      const props = (await startLive(world, slot.load, [viewerOf(member)], loadExterns)) as Json;
      return { start: slot.open, props };
    },
    reaches: (view, person) => inbox.reachesAt(view, people.memberOf(person)),
    admits: (who, person) => rules.admits(who, people.memberOf(person)),
    viewChanged: async (view, placed) => {
      await inbox.viewChanged(view, placed);
      duties.changed();
    },
    externs,
  };
  return {
    seam,
    people,
    rows: store.rows,
    duties,
    me: (person: PersonId) => me({ app, people, rules, inbox }, person),
  };
}

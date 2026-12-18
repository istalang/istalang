/**
 * The mock platform, composed: an installation's people, its Inbox and chat, its pages, its table
 * store and its duties, implementing what the bridge needs of a platform (bridge/seam.ts) for one
 * app's build. A real platform replaces this folder; the bridge is unchanged.
 *
 * - A page opens for a person its `Who` admits, its props loaded live on each visit and handed to its
 *   `open` (contract/app.ista `Page`); any other key is a view the app placed, which the bridge opens.
 * - A page's view is placed `Here` by a context no person started, so it reaches no one's chat.
 * - The externs it binds are the table store's (contract/store.ista) and the installation's data, each
 *   by its qualified name (bridge/program/world.ts `externsByName`).
 */

import type { Json, PersonId } from '../bridge/contract.ts';
import { startLive } from '../bridge/program/calls.ts';
import { externsByName, refusingExterns, type World } from '../bridge/program/world.ts';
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
  const externs = externsByName(build, { ...store.externs, ...installation.data });
  const loadExterns = { ...refusingExterns(build, 'A page load'), ...externs };
  const seam: Platform = {
    viewer: (person) => viewerOf(people.memberOf(person)),
    opens: async (view, person) => {
      const member = people.memberOf(person);
      const slot = app.pages[pageOf(view, person) ?? ''];
      if (slot === undefined) {
        return;
      }
      if (!(await rules.admits(slot.who, member))) {
        return refused('Not yours to open');
      }
      const props = (await startLive(world, slot.load, [viewerOf(member)], loadExterns)) as Json;
      return { _type: 'Opening', start: slot.open, props };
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

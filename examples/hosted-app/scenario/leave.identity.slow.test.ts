/**
 * Identity inside a process that shows several views (messaging-design.md §6: "a view speaks only
 * for itself"): an approver's view saying it is another approver's view must not take that view
 * over, whatever its browser sends. Each view is known by the name its `Started` came from. A page
 * checks who may see it itself: the platform's listing filters only what is shown.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { appBuild } from '../host/host.test-kit.ts';
import { type Member, members } from '../platform/installation/installation.ts';
import { leaveWorld } from './leave.test-kit.ts';

const build = appBuild('leave');

const OMAR: Member = { id: 'omar', name: 'Omar', roles: { leave: ['Approvers'] } };

describe.each(['in process', 'http'] as const)('the views of one process, %s', (transport) => {
  it(
    "keeps Ali on his own view when Omar's view claims to be it",
    async () => {
      (members as Member[]).push(OMAR);
      try {
        const { connect, settled, close, world } = await leaveWorld(build(), transport);
        const sara = connect('sara');
        await sara.openPage('leave', 'leave');
        await settled();
        const [home] = sara.pageOf('leave', 'leave');
        if (home === undefined) {
          throw new Error('The Leave page showed no view.');
        }
        sara.screen.open(home.name);
        await settled();
        await sara.screen.edit(
          home.name,
          '/children/1/children/0/children/0/children/0/value',
          '2027-01-10',
        );
        await sara.screen.edit(home.name, '/children/1/children/0/children/0/children/1/value', 3n);
        sara.screen.press(home.name, '/children/1/children/0/footer/0/children/0/press');
        await settled();
        const ali = connect('ali');
        const omar = connect('omar');
        await settled();
        const [aliView] = ali.placed('Todo');
        const [omarView] = omar.placed('Todo');
        if (aliView === undefined || omarView === undefined) {
          throw new Error('The request reached not both approvers.');
        }
        // Views are numbered in the order they were shown: Sara's tracking 1, Ali's 2, Omar's 3.
        omar.browser.executor.send({
          to: omarView.parent,
          from: omarView.name,
          body: { _type: 'Started', view: 2 },
        });
        await settled();
        ali.screen.open(aliView.name);
        await settled();
        ali.screen.press(aliView.name, '/children/2/children/0/press');
        await settled();
        expect(ali.placed('Todo')).toEqual([]);
        expect(omar.placed('Todo')).toEqual([]);
        expect(world.failures).toEqual([]);
        close();
      } finally {
        (members as Member[]).pop();
      }
    },
    longTestTimeout,
  );

  it(
    'answers a call its view was not given with a refusal on the view, running nothing',
    async () => {
      const { connect, settled, backend, close } = await leaveWorld(build(), transport);
      const sara = connect('sara');
      await sara.openPage('leave', 'leave');
      await settled();
      const [home] = sara.browser.views.get();
      if (home === undefined) {
        throw new Error('The Leave page showed no view.');
      }
      sara.screen.open(home.name);
      await settled();
      sara.browser.executor.send({
        to: home.parent,
        from: home.name,
        body: {
          _type: 'Call',
          key: '',
          run: '/pkg/balances/balances.reset(/lib/contract/people.Viewer, String)',
          arg: 'sara',
        },
      });
      await settled();
      expect(sara.toasts.shown().map(({ message, tone }) => [message, tone])).toEqual([
        ["This view can't call that", 'Danger'],
      ]);
      expect(backend.installation.rows).toEqual([]);
      close();
    },
    longTestTimeout,
  );

  it(
    'shows the Leave page to no one but employees, whatever is posted',
    async () => {
      const { connect, settled, close, world } = await leaveWorld(build(), transport);
      const hana = connect('hana');
      await hana.openPage('leave', 'leave');
      await settled();
      expect([hana.pageOf('leave', 'leave'), world.failures]).toEqual([[], []]);
      close();
    },
    longTestTimeout,
  );
});

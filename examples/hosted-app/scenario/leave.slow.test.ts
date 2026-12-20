/**
 * The leave story (messaging-design.md §9), in process: Sara fills the Leave page, a reload keeps
 * what she typed, she sends it; Ali approves from his To do; Sara follows the outcome and her days
 * left fall; Hana finds and resets them; the yearly reset runs when its day comes; a call Sara's
 * view was never given runs nothing. Each runs in process and over HTTP.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { appBuild, MemoryStorage } from '../host/host.test-kit.ts';
import { leaveWorld } from './leave.test-kit.ts';

const build = appBuild('leave');

const NOWRUZ = BigInt(Date.parse('2027-03-21T00:00:00+03:30'));

describe.each(['in process', 'http'] as const)('the leave story, %s', (transport) => {
  it(
    'runs from a request to its approval, the days left falling, and HR resetting them',
    async () => {
      const { connect, settled, world, backend, close } = await leaveWorld(build(), transport);
      const sarasStorage = new MemoryStorage();
      const sara = connect('sara', sarasStorage);
      await sara.openPage('leave', 'leave');
      await settled();
      const [home] = sara.pageOf('leave', 'leave');
      if (home === undefined) {
        throw new Error('The Leave page showed no view.');
      }
      sara.screen.open(home.name);
      await settled();
      expect(sara.shown(home.name)).toContain('Days left: 26');

      await sara.screen.edit(
        home.name,
        '/children/1/children/0/children/0/children/0/value',
        '2027-01-10',
      );
      await sara.screen.edit(home.name, '/children/1/children/0/children/0/children/1/value', 3n);
      await settled();
      sara.browser.close();
      const reloaded = connect('sara', sarasStorage);
      await settled();
      reloaded.screen.open(home.name);
      await settled();
      expect(reloaded.shown(home.name)).toContain('From="2027-01-10" | Days=3');

      reloaded.screen.press(home.name, '/children/1/children/0/footer/0/children/0/press');
      await settled();
      const [tracking] = reloaded.placed('Following');
      const ali = connect('ali');
      await settled();
      const [approval] = ali.placed('Todo');
      if (tracking === undefined || approval === undefined) {
        throw new Error('The request reached neither Sara nor Ali.');
      }
      ali.screen.open(approval.name);
      await settled();
      expect(ali.shown(approval.name)).toContain('Sara: 3 days from 2027-01-10');
      await ali.screen.edit(approval.name, '/children/1/value', 'Enjoy');
      ali.screen.press(approval.name, '/children/2/children/0/press');
      await settled();
      expect(ali.placed('Todo')).toEqual([]);
      reloaded.screen.open(tracking.name);
      await settled();
      expect(reloaded.shown(tracking.name)).toContain('[Approved] | Enjoy');

      reloaded.screen.open(home.name);
      await settled();
      expect(reloaded.shown(home.name)).toContain('Days left: 23');

      const hana = connect('hana');
      await hana.openPage('leave', 'team');
      await settled();
      const [teamView] = hana.pageOf('leave', 'team');
      if (teamView === undefined) {
        throw new Error('The Team page showed no view.');
      }
      hana.screen.open(teamView.name);
      await settled();
      expect(hana.shown(teamView.name)).toContain('sara | 23');
      hana.screen.press(teamView.name, '/children/1/children/1/rows/0/cells/2/press');
      await settled();
      expect(hana.shown(teamView.name)).toContain('sara | 26');

      const [balance] = backend.installation.rows;
      if (balance !== undefined) {
        balance.data.left = 5n;
      }
      world.clock.set(NOWRUZ);
      await settled();
      hana.screen.open(teamView.name);
      await settled();
      expect(hana.shown(teamView.name)).toContain('sara | 26');
      expect(world.failures).toEqual([]);
      close();
    },
    longTestTimeout,
  );

  it(
    'runs no function a view was not given, whatever its browser sends',
    async () => {
      const { connect, settled, backend, close } = await leaveWorld(build(), transport);
      const sara = connect('sara');
      await sara.openPage('leave', 'leave');
      await settled();
      const [home] = sara.browser.views.get();
      if (home === undefined) {
        throw new Error('The Leave page showed no view.');
      }
      const reset = '/pkg/balances/balances.reset(/lib/contract/people.Viewer, String)';
      sara.browser.executor.send({
        to: home.parent,
        from: home.name,
        body: { _type: 'Call', key: '', run: reset, arg: 'sara' },
      });
      await settled();
      expect(backend.installation.rows).toEqual([]);
      close();
    },
    longTestTimeout,
  );
});

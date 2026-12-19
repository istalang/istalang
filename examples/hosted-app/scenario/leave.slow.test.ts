/**
 * The leave story (messaging-design.md §9), in process: Sara fills the Leave page, a reload keeps
 * what she typed, she sends it; Ali approves from his To do; Sara follows the outcome and her days
 * left fall; Hana finds and resets them; the yearly reset runs when its day comes; a call Sara's
 * view was never given runs nothing. Each runs in process and over HTTP.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../test/timeouts.ts';
import type { Build } from '../host/build/build.ts';
import { MemoryStorage } from '../host/host.test-kit.ts';
import { leaveBuild, leaveWorld } from './leave.test-kit.ts';

let build: Build;
beforeAll(async () => {
  build = await leaveBuild();
}, longTestTimeout);

const NOWRUZ = BigInt(Date.parse('2027-03-21T00:00:00+03:30'));

describe.each(['in process', 'http'] as const)('the leave story, %s', (transport) => {
  it(
    'runs from a request to its approval, the days left falling, and HR resetting them',
    async () => {
      const { connect, settled, world, backend, close } = await leaveWorld(build, transport);
      const sarasStorage = new MemoryStorage();
      const sara = connect('sara', sarasStorage);
      const context = await sara.openPage('leave');
      await settled();
      const [home] = sara.browser.views().filter(({ parent }) => parent === context);
      if (home === undefined) {
        throw new Error('The Leave page showed no view.');
      }
      sara.screen.open(home.name);
      await settled();
      expect(sara.shown(home.name)).toContain('Days left: 26');

      await sara.screen.edit(home.name, '/0/1', '2027-01-10');
      await sara.screen.edit(home.name, '/0/2', 3n);
      await settled();
      sara.browser.close();
      const reloaded = connect('sara', sarasStorage);
      await settled();
      reloaded.screen.open(home.name);
      await settled();
      expect(reloaded.shown(home.name)).toContain('From="2027-01-10" | Days=3');

      reloaded.screen.press(home.name, '/2');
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
      await ali.screen.edit(approval.name, '/1', 'Enjoy');
      ali.screen.press(approval.name, '/2/0');
      await settled();
      expect(ali.placed('Todo')).toEqual([]);
      reloaded.screen.open(tracking.name);
      await settled();
      expect(reloaded.shown(tracking.name)).toContain('[Approved] | Enjoy');

      reloaded.screen.open(home.name);
      await settled();
      expect(reloaded.shown(home.name)).toContain('Days left: 23');

      const hana = connect('hana');
      const team = await hana.openPage('team');
      await settled();
      const [teamView] = hana.browser.views().filter(({ parent }) => parent === team);
      if (teamView === undefined) {
        throw new Error('The Team page showed no view.');
      }
      hana.screen.open(teamView.name);
      await settled();
      expect(hana.shown(teamView.name)).toContain('sara | 23');
      hana.screen.press(teamView.name, '/2/0/2');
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
      const { connect, settled, backend, close } = await leaveWorld(build, transport);
      const sara = connect('sara');
      const context = await sara.openPage('leave');
      await settled();
      const [home] = sara.browser.views();
      if (home === undefined) {
        throw new Error('The Leave page showed no view.');
      }
      const reset = '/pkg/balances/balances.reset(/lib/contract/people.Viewer, String)';
      sara.browser.executor.send({
        to: context,
        from: home.name,
        body: { _type: 'Call', run: reset, arg: 'sara' },
      });
      await settled();
      expect(backend.installation.rows).toEqual([]);
      close();
    },
    longTestTimeout,
  );
});

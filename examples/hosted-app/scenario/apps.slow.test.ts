/**
 * Several apps installed at once (messaging-design.md §0): leave and the probe app (ista/views-test-app)
 * list their services together, and each page or service a person starts runs in its own app.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../test/timeouts.ts';
import type { Build } from '../host/build/build.ts';
import { appBuild, leaveWorld } from './leave.test-kit.ts';

let leave: Build;
let probe: Build;
beforeAll(async () => {
  [leave, probe] = await Promise.all([appBuild(), appBuild('views-test-app')]);
}, longTestTimeout);

describe('two apps installed', () => {
  it(
    'list their services together, each reaching its own app',
    async () => {
      const { connect, settled, close, world } = await leaveWorld(
        leave,
        'in process',
        new Map([['probe', probe]]),
      );
      const sara = connect('sara');
      await settled();
      const me = (await sara.me()) as {
        readonly services: readonly { app: string; key: string }[];
      };
      expect(me.services.map(({ app, key }) => `${app}.${key}`).sort()).toEqual([
        'leave.daysLeft',
        'leave.requestLeave',
        'probe.fleeting',
      ]);
      await sara.openPage('probe', 'probe');
      await sara.startService('leave', 'daysLeft');
      await settled();
      const [probePage] = sara.pageOf('probe', 'probe');
      const [daysLeft] = sara.placed('Here');
      expect([probePage?.app, daysLeft?.app]).toEqual(['probe', 'leave']);
      for (const view of [probePage, daysLeft]) {
        if (view !== undefined) {
          sara.screen.open(view.name);
        }
      }
      await settled();
      expect(sara.shown(daysLeft?.name ?? '')).toContain('Days left: 26');
      expect(sara.shown(probePage?.name ?? '')).toContain('sara:2');
      expect(world.failures).toEqual([]);
      close();
    },
    longTestTimeout,
  );
});

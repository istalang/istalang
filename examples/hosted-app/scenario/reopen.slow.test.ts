/**
 * A page reopened after its data changed: appkit asks a view's queries again each time it is opened,
 * so the page shows the data as it is now, never what it cached on an earlier visit.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { leaveBuild } from '../bridge/program/node.test-kit.ts';
import type { Build } from '../bridge/program/world.ts';
import { pageView } from '../platform/app/slots.ts';
import { ali, hana, requestLeave } from './leave.test-kit.ts';
import { inProcess, scenarioWorld } from './scenario.ts';
import { visitorOf } from './visitor.ts';

let build: Build;
beforeAll(async () => {
  build = await leaveBuild();
}, longTestTimeout);

describe('a page reopened after its data changed', { timeout: longTestTimeout }, () => {
  it('shows the data as it is now', async () => {
    const setting = inProcess(scenarioWorld(build));
    const { world, server, platform } = setting;
    const team = pageView('team', hana);
    const hr = visitorOf(world, server, platform.people.memberOf(hana));
    const before = hr.text(await hr.open(team));
    hr.close();
    await requestLeave(setting);
    const approver = visitorOf(world, server, platform.people.memberOf(ali));
    const [approval] = (await platform.me(ali)).inbox;
    expect(await approver.press(await approver.open(approval?.view ?? ''), 'Approve')).toBe('ok');
    approver.close();
    const reopened = await hr.open(team);
    await hr.until(reopened, (text) => text.includes('| 24 |'));
    expect(hr.text(reopened)).not.toBe(before);
    hr.close();
  });
});

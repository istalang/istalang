/**
 * The host as it is, bridge and mock platform, running a second app built on stubkit rather than
 * appkit: the app contract is all the host relies on, so its page, its action and the view the
 * action places work with no host change.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../test/timeouts.ts';
import { stubBuild } from './bridge/program/node.test-kit.ts';
import { pageView } from './platform/app/slots.ts';
import { directoryOf } from './platform/installation.ts';
import { actionRun, inProcessWith, scenarioWorld } from './scenario/scenario.ts';
import { visitorOf } from './scenario/visitor.ts';

const people = directoryOf([
  { person: { id: 'p1', name: 'Pat' }, lang: 'en', roles: ['Everyone'] },
]);
const pat = people.memberOf('p1');

describe('the host running an app on another library', { timeout: longTestTimeout }, () => {
  it('opens its page, starts its action and runs the view it places', async () => {
    const { world, server, platform } = inProcessWith(scenarioWorld(await stubBuild()), {
      people,
      zone: 'UTC',
      data: {},
    });
    const tab = visitorOf(world, server, pat);
    const home = await tab.open(pageView('home', 'p1'));
    expect(tab.text(home)).toBe('# Home | Count: 0 | <Add>');
    expect(await tab.press(home, 'Add')).toBe('ok');
    expect(tab.text(home)).toBe('# Home | Count: 1 | <Add>');
    expect(await server.call('p1', actionRun(world.build, 'greet'), {})).toEqual({
      _type: 'Running',
    });
    const [counter] = (await platform.me('p1')).chat;
    const placed = await tab.open(counter?.view ?? '');
    await tab.press(placed, 'Add');
    await tab.press(placed, 'Add');
    expect(tab.text(placed)).toBe('# Counter for Pat | Count: 2 | <Add>');
    tab.close();
  });
});

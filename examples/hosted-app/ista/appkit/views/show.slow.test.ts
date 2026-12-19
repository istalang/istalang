/**
 * appkit's views on the host (show.ista, view-instance.ista), over the views test app
 * (ista/views-test-app): what a view may call or query, as whom, what a call re-asks, the props an
 * opened view is given, and a view let go of before it started.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../../test/timeouts.ts';
import {
  appBuild,
  browserOf,
  serverOf,
  settle,
  viewerOf,
  type World,
  worldOf,
} from '../../../host/host.test-kit.ts';
import { installationOf } from '../../../platform/installation/installation.ts';
import { INIT } from '../../../platform/slots/slots.ts';
import { toastsOf } from '../../../platform/web/toasts.ts';
import type { Node } from '../../../uikit/components.ts';
import { textOf } from '../../../uikit/drawing.tsx';

const build = appBuild('views-test-app');

const APP = 'probe';
/** The probe page's process, the app's first spawn, and its view. */
const PAGE = `${APP}/1`;
const VIEW = `${PAGE}/1`;

/** A world with the probe app installed alone. */
const probeWorld = () => ({ ...worldOf(build()), builds: new Map([[APP, build()]]) });

/** The probe app installed, Sara's probe page opened, her browser connected and its view opened. */
async function opened(world: World) {
  const server = serverOf(world, installationOf(world.clock).externsOf(APP));
  const tell = (body: unknown) => server.executor.send({ to: APP, from: 'platform', body });
  await server.executor.start(APP, APP, INIT, []);
  tell({ _type: 'Open', page: 'probe', viewer: viewerOf('sara') });
  const toasts = toastsOf();
  const sara = browserOf(world, server, 'sara', { externs: toasts.externs });
  const settled = () => settle(server, sara);
  await settled();
  const shown = () => {
    const output = sara.screen.findLast(({ from }) => from === VIEW)?.body;
    return output as { readonly drawing: Node } | undefined;
  };
  /** What the person was last told in a toast, if anything. */
  const told = () => toasts.shown().at(-1)?.message;
  const send = async (body: unknown) => {
    sara.input(VIEW, body);
    await settled();
    return { text: textOf(shown()?.drawing), told: told() };
  };
  const press = (node: string) => send({ _type: 'Event', node, value: null });
  return { server, tell, sara, settled, send, press, open: () => send({ _type: 'Opened' }) };
}

describe("a view's process", () => {
  it(
    'runs what a view is given as the person it is shown to, and its calls ask again',
    async () => {
      const { open, press } = await opened(probeWorld());
      expect((await open()).text).toContain('sara:2');
      expect((await press('/children/1/press')).text).toContain('sara:3');
    },
    longTestTimeout,
  );

  it(
    'runs no call or query a view was not given, and answers it refused',
    async () => {
      const world = probeWorld();
      const { open, press, sara, settled } = await opened(world);
      await open();
      expect(await press('/children/2/press')).toMatchObject({
        text: expect.stringContaining('sara:2'),
        told: "This view can't call that",
      });
      const free = '/pkg/app.free(/lib/contract/people.Viewer, Int)';
      sara.executor.send({
        to: PAGE,
        from: VIEW,
        body: { _type: 'Ask', key: 'free', run: free, arg: 100n },
      });
      await settled();
      expect((await press('/children/1/press')).text).toContain('sara:3');
      expect(world.failures).toEqual([]);
    },
    longTestTimeout,
  );

  it(
    'gives a view new props, its query asked again, and an opened view the latest',
    async () => {
      const world = probeWorld();
      const { open, press, server, sara } = await opened(world);
      await open();
      expect((await press('/children/3/press')).text).toContain('sara:4');
      const fresh = browserOf(world, server, 'sara');
      await settle(server, sara, fresh);
      fresh.input(VIEW, { _type: 'Opened' });
      await settle(server, sara, fresh);
      expect(textOf((fresh.shown() as { drawing: Node }).drawing)).toContain('sara:4');
    },
    longTestTimeout,
  );

  it(
    'retires a view let go of before it started',
    async () => {
      const world = probeWorld();
      const { tell, sara, settled } = await opened(world);
      tell({ _type: 'Start', service: 'fleeting', viewer: viewerOf('sara') });
      await settled();
      expect(sara.views.get().map(({ name }) => name)).toEqual([VIEW]);
    },
    longTestTimeout,
  );
});

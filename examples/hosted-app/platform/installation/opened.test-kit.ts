/**
 * An installed app's page opened by Sara in her browser, as the tests of an app's screens drive it:
 * what the page's view last drew, its inputs, and the toasts it told. The app runs alone in its
 * world, under the installation's externs; its page is the app's first spawn, so its view is the
 * page's first.
 */

import {
  appBuild,
  browserOf,
  MemoryStorage,
  serverOf,
  settle,
  viewerOf,
  type World,
  worldOf,
} from '../../host/host.test-kit.ts';
import { COMPONENTS } from '../../uikit/components.ts';
import { nodesOf, textOf } from '../../uikit/drawing.tsx';
import { INIT } from '../slots/slots.ts';
import type { Output } from '../web/screen.ts';
import { toastsOf } from '../web/toasts/toasts.ts';
import { installationOf } from './installation.ts';

/** The app built from its `folder` under `ista/`, installed alone as `app`. */
export function appWorld(folder: string, app: string): () => World {
  const build = appBuild(folder);
  return () => ({ ...worldOf(build()), builds: new Map([[app, build()]]) });
}

/** The opened page's process, `app`'s first spawn. */
export const pageOf = (app: string) => `${app}/1`;
/** The opened page's view, the page's first spawn. */
export const viewOfPage = (app: string) => `${pageOf(app)}/1`;
/** The modal `view` opens first: the view's first spawn. */
export const modalOfView = (view: string) => `${view}/1`;

/** What `view` last sent `screen`. */
export const lastOutput = (screen: readonly { from: string; body: unknown }[], view: string) =>
  screen.findLast(({ from }) => from === view)?.body as Output | undefined;

/** `app` started on a server of its own, under the installation's externs. */
async function started(world: World, app: string) {
  const installation = installationOf(world.clock);
  const server = serverOf(world, installation.externsOf(app));
  await server.executor.start(app, app, INIT, []);
  return { installation, server };
}

/** The keys of the pages `app` registers once started. */
export async function pagesOf(world: World, app: string): Promise<readonly string[]> {
  const { installation, server } = await started(world, app);
  await settle(server);
  return installation.registry.listed((slot) => slot.app === app).pages.map((slot) => slot.key);
}

/** `app` started, Sara's `page` of it opened, her browser connected; `open` opens its view. */
export async function opened(world: World, app: string, page: string) {
  const { server } = await started(world, app);
  const tell = (body: unknown) => server.executor.send({ to: app, from: 'platform', body });
  tell({ _type: 'Open', page, viewer: viewerOf('sara') });
  const toasts = toastsOf();
  const storage = new MemoryStorage();
  const sara = browserOf(world, server, 'sara', { externs: toasts.externs, storage });
  const settled = () => settle(server, sara);
  await settled();
  const view = viewOfPage(app);
  const shown = () => lastOutput(sara.screen, view);
  /** What the person was last told in a toast, if anything. */
  const told = () => toasts.shown().at(-1)?.message;
  const send = async (body: unknown, to = view) => {
    sara.input(to, body);
    await settled();
    return { text: textOf(shown()?.drawing), told: told() };
  };
  const press = (node: string, to = view) => send({ _type: 'Event', node, value: null }, to);
  /** Sets an input's `value` at `node` of `to`, as typing or choosing does. */
  const edit = (node: string, value: unknown, to = view) =>
    send({ _type: 'Event', node, value }, to);
  return {
    server,
    tell,
    sara,
    storage,
    settled,
    shown,
    send,
    press,
    edit,
    told,
    open: () => send({ _type: 'Opened' }),
  };
}

/**
 * The kit's components that none of `pages` of `app` draws once opened, each page in a world of its
 * own: what a catalogue of the kit (the kitchen, the showcase) still misses.
 */
export async function componentsUndrawn(
  world: () => World,
  app: string,
  pages: readonly string[],
): Promise<readonly string[]> {
  const drawn = new Set<string>();
  for (const page of pages) {
    // biome-ignore lint/performance/noAwaitInLoops: each page opens in a world of its own.
    const view = await opened(world(), app, page);
    await view.open();
    const drawing = view.shown()?.drawing;
    if (drawing === undefined) {
      throw new Error(`the ${page} page drew nothing`);
    }
    for (const node of nodesOf(drawing)) {
      drawn.add(node._type);
    }
  }
  return COMPONENTS.map(({ name }) => name).filter((name) => !drawn.has(name));
}

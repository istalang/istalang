/**
 * The views test app (ista/views-test-app) installed alone, one of its pages opened by Sara in her
 * browser, as the tests of appkit's views (appkit/views/show.slow.test.ts) and of the app's own
 * screens (purchase/review.slow.test.ts) drive it: what the page's view last drew, and its inputs.
 *
 * - The page opened is the app's first spawn, so its view is `VIEW` and a modal the view opens
 *   first `MODAL`, whichever page it is.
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
import { installationOf } from '../../platform/installation/installation.ts';
import { INIT } from '../../platform/slots/slots.ts';
import { toastsOf } from '../../platform/web/toasts.ts';
import type { Node } from '../../uikit/components.ts';
import { textOf } from '../../uikit/drawing.tsx';

const build = appBuild('views-test-app');

const APP = 'probe';
/** The opened page's process, the app's first spawn, and its view. */
export const PAGE = `${APP}/1`;
export const VIEW = `${PAGE}/1`;
/** The modal the view opens first: the view's first spawn. */
export const MODAL = `${VIEW}/1`;

/** A world with the views test app installed alone. */
export const probeWorld = () => ({ ...worldOf(build()), builds: new Map([[APP, build()]]) });

/** A view's output, as the screen has it. */
export interface Output {
  readonly drawing: Node;
  readonly covered: { readonly view: string; readonly title: string } | null;
}

/** What `view` last sent `screen`. */
export const lastOutput = (screen: readonly { from: string; body: unknown }[], view: string) =>
  screen.findLast(({ from }) => from === view)?.body as Output | undefined;

/** The app installed, Sara's `page` opened, her browser connected; `open` opens its view. */
export async function opened(world: World, page = 'probe') {
  const server = serverOf(world, installationOf(world.clock).externsOf(APP));
  const tell = (body: unknown) => server.executor.send({ to: APP, from: 'platform', body });
  await server.executor.start(APP, APP, INIT, []);
  tell({ _type: 'Open', page, viewer: viewerOf('sara') });
  const toasts = toastsOf();
  const storage = new MemoryStorage();
  const sara = browserOf(world, server, 'sara', { externs: toasts.externs, storage });
  const settled = () => settle(server, sara);
  await settled();
  const shown = () => lastOutput(sara.screen, VIEW);
  /** What the person was last told in a toast, if anything. */
  const told = () => toasts.shown().at(-1)?.message;
  const send = async (body: unknown, view = VIEW) => {
    sara.input(view, body);
    await settled();
    return { text: textOf(shown()?.drawing), told: told() };
  };
  const press = (node: string, view = VIEW) => send({ _type: 'Event', node, value: null }, view);
  /** Sets a bind's `value` at `node` of `view`, as typing or choosing does. */
  const edit = (node: string, value: unknown, view = VIEW) =>
    send({ _type: 'Event', node, value }, view);
  return {
    server,
    tell,
    sara,
    storage,
    settled,
    send,
    press,
    edit,
    told,
    open: () => send({ _type: 'Opened' }),
  };
}

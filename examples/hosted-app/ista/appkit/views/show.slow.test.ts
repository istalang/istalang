/**
 * appkit's views on the host (show.ista, view-instance.ista, handlers.ista), over the views test app
 * (ista/views-test-app): what a view may call or query, as whom, what a call re-asks, the props an
 * opened view is given, a view let go of before it started; and a view's handlers: drawn while they
 * wait, a modal over the view, a confirmation, and all of it kept across a reload.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../../test/timeouts.ts';
import {
  appBuild,
  browserOf,
  MemoryStorage,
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
/** The modal the view opens first: the view's first spawn. */
const MODAL = `${VIEW}/1`;

/** A world with the probe app installed alone. */
const probeWorld = () => ({ ...worldOf(build()), builds: new Map([[APP, build()]]) });

/** The probe app installed, Sara's probe page opened, her browser connected and its view opened. */
async function opened(world: World) {
  const server = serverOf(world, installationOf(world.clock).externsOf(APP));
  const tell = (body: unknown) => server.executor.send({ to: APP, from: 'platform', body });
  await server.executor.start(APP, APP, INIT, []);
  tell({ _type: 'Open', page: 'probe', viewer: viewerOf('sara') });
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
  return {
    server,
    tell,
    sara,
    storage,
    settled,
    send,
    press,
    told,
    open: () => send({ _type: 'Opened' }),
  };
}

/** The probe view's handlers' buttons (ista/views-test-app). */
const WORK = '/children/6/press';
const ASK = '/children/7/press';
const SURE = '/children/8/press';
/** The ask modal's buttons, and the confirmation "Really" opens over it (askView, ista/views-test-app). */
const FREE = '/children/4/press';
const REALLY = '/children/5/press';
const NESTED = `${MODAL}/1`;

/** A view's output, as the screen has it. */
interface Output {
  readonly drawing: Node;
  readonly covered: { readonly view: string; readonly title: string } | null;
}

/** What `view` last sent `screen`. */
const lastOutput = (screen: readonly { from: string; body: unknown }[], view: string) =>
  screen.findLast(({ from }) => from === view)?.body as Output | undefined;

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

describe("a view's handlers", () => {
  it(
    'draw what a handler set before it waits, take edits meanwhile, and draw what it set after',
    async () => {
      const { open, sara, settled } = await opened(probeWorld());
      await open();
      sara.input(VIEW, { _type: 'Event', node: WORK, value: null });
      sara.input(VIEW, { _type: 'Event', node: '/children/5/value', value: 4n });
      await settled();
      const texts = sara.screen
        .filter(({ from }) => from === VIEW)
        .map(({ body }) => textOf((body as Output).drawing));
      expect(texts.some((text) => text.includes('step:working') && text.includes('Typed=4'))).toBe(
        true,
      );
      expect(texts.at(-1)).toContain('step:worked:true');
      expect(texts.at(-1)).toContain('sara:3');
    },
    longTestTimeout,
  );

  it(
    'open a modal over the view, which queries and calls through it, and give what it responds',
    async () => {
      const { open, press, sara } = await opened(probeWorld());
      await open();
      await press(ASK);
      expect(lastOutput(sara.screen, VIEW)?.covered).toMatchObject({ view: MODAL, title: 'Ask' });
      await press('/children/1/press', MODAL);
      expect(textOf(lastOutput(sara.screen, MODAL)?.drawing)).toContain('sara:20');
      const { text } = await press('/children/2/press', MODAL);
      expect(text).toContain('step:asked:7');
      expect(lastOutput(sara.screen, VIEW)?.covered).toBeNull();
      expect(sara.executor.has(MODAL)).toBe(false);
    },
    longTestTimeout,
  );

  it(
    'give none for a modal closed, and do a confirmed action only once confirmed',
    async () => {
      const { open, press, send, sara } = await opened(probeWorld());
      /** The modal over the view now. */
      const modal = () => lastOutput(sara.screen, VIEW)?.covered?.view ?? '';
      await open();
      await press(ASK);
      expect((await send({ _type: 'Dismissed' }, modal())).text).toContain('step:asked:-1');
      await press(SURE);
      expect(lastOutput(sara.screen, VIEW)?.covered).toMatchObject({ title: 'Sure?' });
      expect((await send({ _type: 'Dismissed' }, modal())).text).toContain('step:asked:-1');
      await press(SURE);
      expect((await press('/children/1/press', modal())).text).toContain('step:sure');
    },
    longTestTimeout,
  );

  it(
    'end a modal that responded from a handler, and open no second modal over a view',
    async () => {
      const { open, press, sara, told } = await opened(probeWorld());
      await open();
      await press(ASK);
      expect((await press(SURE)).told).toBe('Another dialog is open');
      expect(lastOutput(sara.screen, VIEW)?.covered).toMatchObject({ view: MODAL });
      const { text } = await press('/children/3/press', MODAL);
      expect(text).toContain('step:asked:8');
      const drawn = sara.screen.filter(({ from }) => from === MODAL).length;
      expect((await press('/children/3/press', MODAL)).text).toContain('step:asked:8');
      expect(sara.screen.filter(({ from }) => from === MODAL)).toHaveLength(drawn);
      expect(told()).toBe('Another dialog is open');
    },
    longTestTimeout,
  );

  it(
    'keep a view waiting on its modal across a reload',
    async () => {
      const world = probeWorld();
      const { open, press, send, sara, server, storage } = await opened(world);
      await open();
      await send({ _type: 'Event', node: '/children/5/value', value: 4n });
      await press(ASK);
      sara.close();
      const fresh = browserOf(world, server, 'sara', { storage });
      await settle(server, fresh);
      fresh.input(VIEW, { _type: 'Opened' });
      await settle(server, fresh);
      expect(lastOutput(fresh.screen, VIEW)?.covered).toMatchObject({ view: MODAL });
      expect(textOf(lastOutput(fresh.screen, VIEW)?.drawing)).toContain('Typed=4');
      fresh.input(MODAL, { _type: 'Event', node: '/children/2/press', value: null });
      await settle(server, fresh);
      expect(textOf(lastOutput(fresh.screen, VIEW)?.drawing)).toContain('step:asked:7');
      expect(world.failures).toEqual([]);
    },
    longTestTimeout,
  );
});

describe("a view's handlers, at their edges", () => {
  /** The probe view's "Done" button: responds, so its page gives the view new props. */
  const Done = '/children/3/press';

  it(
    'do nothing when the person cancels the confirmation, and ask again the next press',
    async () => {
      const { open, press, sara } = await opened(probeWorld());
      await open();
      await press(SURE);
      const cancelled = await press('/children/0/press', MODAL);
      expect(cancelled.text).not.toContain('step:sure');
      expect(lastOutput(sara.screen, VIEW)?.covered).toBeNull();
      await press(SURE);
      expect(lastOutput(sara.screen, VIEW)?.covered).toMatchObject({ title: 'Sure?' });
    },
    longTestTimeout,
  );

  it(
    'write into the view as it stands after its page gave it new props while a modal waited',
    async () => {
      const { open, press, sara } = await opened(probeWorld());
      await open();
      await press(ASK);
      await press(Done);
      expect(textOf(lastOutput(sara.screen, VIEW)?.drawing)).toContain('sara:');
      const { text } = await press('/children/2/press', MODAL);
      expect(text).toContain('step:asked:7');
    },
    longTestTimeout,
  );

  it(
    'run two at once, each call answered to its own handler',
    async () => {
      const { open, sara, settled } = await opened(probeWorld());
      await open();
      const work = { _type: 'Event', node: WORK, value: null };
      sara.input(VIEW, work);
      sara.input(VIEW, work);
      await settled();
      const text = textOf(lastOutput(sara.screen, VIEW)?.drawing);
      expect(text).toContain('step:worked:true');
      // `bump` adds 1 per press; the view's own tally shows both.
      expect(text).toContain('sara:4');
    },
    longTestTimeout,
  );
});

describe('a modal, at its reach', () => {
  it(
    'runs no call its opener was not given, and answers it refused',
    async () => {
      const { open, press, told, sara } = await opened(probeWorld());
      await open();
      await press(ASK);
      expect((await press(FREE, MODAL)).told).toBe("This view can't call that");
      expect(told()).toBe("This view can't call that");
      expect(lastOutput(sara.screen, VIEW)?.covered).toMatchObject({ view: MODAL });
    },
    longTestTimeout,
  );

  it(
    'opens a modal of its own, which a confirmation ends and leaves no instance behind',
    async () => {
      const { open, press, sara } = await opened(probeWorld());
      await open();
      await press(ASK);
      await press(REALLY, MODAL);
      expect(lastOutput(sara.screen, MODAL)?.covered).toMatchObject({ view: NESTED });
      await press('/children/1/press', NESTED);
      expect(textOf(lastOutput(sara.screen, MODAL)?.drawing)).toContain('note:noted');
      expect(lastOutput(sara.screen, MODAL)?.covered).toBeNull();
      expect(sara.executor.has(NESTED)).toBe(false);
      await press('/children/2/press', MODAL);
      expect(textOf(lastOutput(sara.screen, VIEW)?.drawing)).toContain('step:asked:7');
      expect(sara.executor.has(MODAL)).toBe(false);
    },
    longTestTimeout,
  );

  it(
    'takes its own modal with it when it is closed, and its opener gets none',
    async () => {
      const { open, press, send, sara } = await opened(probeWorld());
      await open();
      await press(ASK);
      await press(REALLY, MODAL);
      expect(sara.executor.has(NESTED)).toBe(true);
      const { text } = await send({ _type: 'Dismissed' }, MODAL);
      expect(text).toContain('step:asked:-1');
      expect(sara.executor.has(MODAL)).toBe(false);
      expect(sara.executor.has(NESTED)).toBe(false);
      expect(sara.views.get().map(({ name }) => name)).toEqual([VIEW]);
    },
    longTestTimeout,
  );

  it(
    'can be closed after a reload, and its opener keeps what it had',
    async () => {
      const world = probeWorld();
      const { open, press, send, sara, server, storage } = await opened(world);
      await open();
      await send({ _type: 'Event', node: '/children/5/value', value: 4n });
      await press(ASK);
      sara.close();
      const fresh = browserOf(world, server, 'sara', { storage });
      await settle(server, fresh);
      fresh.input(VIEW, { _type: 'Opened' });
      await settle(server, fresh);
      fresh.input(MODAL, { _type: 'Dismissed' });
      await settle(server, fresh);
      const view = lastOutput(fresh.screen, VIEW);
      expect(view?.covered).toBeNull();
      expect(textOf(view?.drawing)).toContain('step:asked:-1');
      expect(textOf(view?.drawing)).toContain('Typed=4');
      expect(fresh.executor.has(MODAL)).toBe(false);
      expect(world.failures).toEqual([]);
    },
    longTestTimeout,
  );
});

/**
 * The kitchen shows the whole kit: every page it registers opens and draws, and together they draw
 * every component the kit declares (uikit/components.ts), so a component added to the kit and not to
 * the kitchen fails here.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { appWorld, opened } from '../../platform/installation/opened.test-kit.ts';
import { COMPONENTS } from '../../uikit/components.ts';

const APP = 'kitchen';
const kitchenWorld = appWorld('kitchen', APP);

/** Every component kind drawn in `node`, wherever it nests. */
function kindsIn(node: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(node)) {
    for (const each of node) {
      kindsIn(each, into);
    }
  } else if (typeof node === 'object' && node !== null) {
    const { _type } = node as { _type?: unknown };
    if (typeof _type === 'string') {
      into.add(_type);
    }
    for (const value of Object.values(node)) {
      kindsIn(value, into);
    }
  }
  return into;
}

/** What `page` of the kitchen draws once opened, in a world of its own. */
async function drawnPage(page: string) {
  const kitchen = await opened(kitchenWorld(), APP, page);
  await kitchen.open();
  return { drawing: kitchen.shown()?.drawing, pages: kitchen.pages() };
}

describe('the kitchen', () => {
  it(
    'draws every component of the kit across its pages',
    async () => {
      const first = await drawnPage('layout');
      const keys = first.pages.filter((slot) => slot.app === APP).map((slot) => slot.key);
      const drawn = new Set<string>();
      for (const key of keys) {
        // biome-ignore lint/performance/noAwaitInLoops: each page opens in a world of its own.
        const { drawing } = await drawnPage(key);
        expect(drawing, `the ${key} page drew nothing`).toBeDefined();
        kindsIn(drawing, drawn);
      }
      const missing = COMPONENTS.map(({ name }) => name).filter((name) => !drawn.has(name));
      expect(missing).toEqual([]);
    },
    longTestTimeout,
  );
});

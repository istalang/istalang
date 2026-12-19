/**
 * The kitchen shows the whole kit: every page it registers opens and draws, and together they draw
 * every component the kit declares (uikit/components.ts), so a component added to the kit and not to
 * the kitchen fails here.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { appWorld, opened, pagesOf } from '../../platform/installation/opened.test-kit.ts';
import { COMPONENTS } from '../../uikit/components.ts';
import { nodesOf } from '../../uikit/drawing.tsx';

const APP = 'kitchen';
const kitchenWorld = appWorld('kitchen', APP);

/** What `page` of the kitchen draws once opened, in a world of its own. */
async function drawnPage(page: string) {
  const kitchen = await opened(kitchenWorld(), APP, page);
  await kitchen.open();
  return kitchen.shown()?.drawing;
}

describe('the kitchen', () => {
  it(
    'draws every component of the kit across its pages',
    async () => {
      const drawn = new Set<string>();
      for (const key of await pagesOf(kitchenWorld(), APP)) {
        // biome-ignore lint/performance/noAwaitInLoops: each page opens in a world of its own.
        const drawing = await drawnPage(key);
        expect(drawing, `the ${key} page drew nothing`).toBeDefined();
        for (const node of nodesOf(drawing)) {
          drawn.add(node._type);
        }
      }
      const missing = COMPONENTS.map(({ name }) => name).filter((name) => !drawn.has(name));
      expect(missing).toEqual([]);
    },
    longTestTimeout,
  );
});

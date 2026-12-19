/**
 * The kitchen shows the whole kit: every page it registers opens and draws, and together they draw
 * every component the kit declares (uikit/components.ts), so a component added to the kit and not to
 * the kitchen fails here.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import {
  appWorld,
  componentsUndrawn,
  pagesOf,
} from '../../platform/installation/opened.test-kit.ts';

const APP = 'kitchen';
const kitchenWorld = appWorld('kitchen', APP);

describe('the kitchen', () => {
  it(
    'draws every component of the kit across its pages',
    async () => {
      const pages = await pagesOf(kitchenWorld(), APP);
      expect(await componentsUndrawn(kitchenWorld, APP, pages)).toEqual([]);
    },
    longTestTimeout,
  );
});

/**
 * The showcase uses the whole kit: each of its pages opens and draws, and together they draw every
 * component the kit declares (uikit/components.ts), as product screens rather than the kitchen's
 * catalogue.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { componentsUndrawn, pagesOf } from '../../platform/installation/opened.test-kit.ts';
import { APP, showcaseWorld } from './showcase.test-kit.ts';

describe('the showcase', () => {
  it(
    'draws every component of the kit across its pages',
    async () => {
      const pages = await pagesOf(showcaseWorld(), APP);
      expect(await componentsUndrawn(showcaseWorld, APP, pages)).toEqual([]);
    },
    longTestTimeout,
  );
});

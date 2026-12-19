/**
 * The views test app (ista/views-test-app) installed alone, as the tests of appkit's views
 * (appkit/views/show.slow.test.ts) and of the app's own screens (purchase/review.slow.test.ts) open
 * its pages (platform/installation/opened.test-kit.ts).
 *
 * - The page opened is the app's first spawn, so its view is `VIEW` and a modal the view opens
 *   first `MODAL`, whichever page it is.
 */

import type { World } from '../../host/host.test-kit.ts';
import { appWorld, opened, viewOfPage } from '../../platform/installation/opened.test-kit.ts';

const APP = 'probe';
/** The opened page's process, the app's first spawn, and its view. */
export const VIEW = viewOfPage(APP);
export const PAGE = VIEW.slice(0, VIEW.lastIndexOf('/'));
/** The modal the view opens first: the view's first spawn. */
export const MODAL = `${VIEW}/1`;

/** A world with the views test app installed alone. */
export const probeWorld = appWorld('views-test-app', APP);

/** The app's `page` opened by Sara (its `probe` page unless named). */
export const probeOpened = (world: World, page = 'probe') => opened(world, APP, page);

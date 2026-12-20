/**
 * The views test app (ista/views-test-app) installed alone, as the tests of appkit's views
 * (appkit/views/show.slow.test.ts) open its pages (platform/installation/opened.test-kit.ts).
 *
 * - The page opened is the app's first spawn, so its view is `VIEW` and a modal the view opens
 *   first `MODAL`, whichever page it is.
 */

import type { World } from '../../host/host.test-kit.ts';
import {
  appWorld,
  modalOfView,
  opened,
  pageOf,
  viewOfPage,
} from '../../platform/installation/opened.test-kit.ts';

const APP = 'probe';
/** The opened page's process, the app's first spawn, and its view. */
export const PAGE = pageOf(APP);
export const VIEW = viewOfPage(APP);
/** The modal the view opens first. */
export const MODAL = modalOfView(VIEW);

/** A world with the views test app installed alone. */
export const probeWorld = appWorld('views-test-app', APP);

/** The app's probe page opened by Sara. */
export const probeOpened = (world: World) => opened(world, APP, 'probe');

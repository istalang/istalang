/**
 * The order form as the app serves it: its program, built from its demo, and its sources' mocks.
 */

import program from '../../../build/order.live.js';
import type { Sample } from '../../sample.ts';
import { sourceMocks } from '../../sources/mocks.ts';

export const sample: Sample = {
  title: 'Order',
  program,
  sources: sourceMocks,
};

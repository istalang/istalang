/**
 * The order form as the app serves it, with its demo's params and user.
 */

import program from '../../../build/order.live.js';
import type { Sample } from '../../sample.ts';
import { sourceMocks } from '../../sources/mocks.ts';

export const sample: Sample = {
  title: 'Order',
  program,
  arguments: [
    { region: 'eu' },
    { id: 'u1', name: 'Ann', lang: 'en', role: 'buyer', today: '2026-11-15' },
  ],
  sources: sourceMocks,
};

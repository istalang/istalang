/**
 * The order form as the app serves it: its program, built from its demo, and its sources' mocks.
 */

import { ShoppingCart } from 'lucide-react';
import program from '../../../build/order.live.js';
import type { Sample } from '../../sample.ts';
import { sourceMocks } from '../../sources/mocks.ts';

export const sample: Sample = {
  title: 'Order',
  summary: 'Dependent selects, a table of items with a live total, and a payment choice.',
  icon: ShoppingCart,
  program,
  sources: sourceMocks,
};

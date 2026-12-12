/**
 * The supplier form as the app serves it, with its demo's params and user.
 */

import program from '../../../build/supplier.live.js';
import type { Sample } from '../../sample.ts';
import { sourceMocks } from '../../sources/mocks.ts';
import { supplierMocks } from './supplier-mocks.ts';

export const sample: Sample = {
  title: 'Supplier',
  program,
  arguments: [
    {
      region: 'eu',
      tier: 'gold',
      products: [
        { sku: 'p1', name: 'Widget' },
        { sku: 'p2', name: 'Gadget' },
      ],
      owner: { id: 'o1', name: 'Olga' },
    },
    { id: 'u1', name: 'Ann', lang: 'de', role: 'buyer', today: '2026-11-15' },
  ],
  sources: { ...sourceMocks, ...supplierMocks },
};

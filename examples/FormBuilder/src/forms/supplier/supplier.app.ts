/**
 * The supplier form as the app serves it: its program, built from its demo, and its sources' mocks.
 */

import { Building2 } from 'lucide-react';
import program from '../../../build/supplier.live.js';
import type { Sample } from '../../sample.ts';
import { sourceMocks } from '../../sources/mocks.ts';
import { supplierMocks } from './supplier-mocks.ts';

export const sample: Sample = {
  title: 'Supplier',
  summary: 'A four-step wizard: lookups, cards, uploads and a mounted questionnaire.',
  icon: Building2,
  program,
  sources: { ...sourceMocks, ...supplierMocks },
};

/** A size's name, as every sized view keys its classes by it. */

import type { z } from 'zod';
import type { size } from './size.schema.ts';

export type SizeName = z.output<typeof size>['_type'];

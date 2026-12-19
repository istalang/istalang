/** A tone's name, as a badge or button keys its classes by it. */

import type { z } from 'zod';
import type { tone } from './tone.schema.ts';

export type ToneName = z.output<typeof tone>['_type'];

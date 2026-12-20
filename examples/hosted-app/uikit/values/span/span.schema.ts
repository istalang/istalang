/** How much of a Grid's or a Form's row a child takes: its own cell, or the whole row. */

import { enumOf } from '../../kit/ista-types.ts';

export const span = enumOf('Span', ['Cell', 'Full']);

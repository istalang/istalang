/**
 * The one alignment list: how a container lines up its children, a table column its cells, a text
 * its lines. Each component reads the alignments that mean something for it (kit-design.md §1).
 */

import { enumOf } from '../../kit/ista-types.ts';

export const align = enumOf('Align', ['Start', 'Center', 'End', 'Stretch', 'Baseline']);

/**
 * Label and value pairs showing a record (kit: DescriptionList), its pairs its children
 * (`descriptionItem`), in up to `columns` columns, which narrow boxes reduce as a Grid's: at most 2
 * from regular, 1 compact, its labels then above their values.
 */

import { int } from '../../kit/ista-types.ts';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const descriptionList = defineComponent('DescriptionList', {
  columns: int().default(2n),
  items: nested({ trailing: true }),
});

/**
 * Picking one value from a list, none until one is picked (kit: Select); `multiSelect` picks several,
 * two components since what each binds differs (`select` itself is ista's keyword). Both take the
 * list's props (../list-props.ts) and draw through one picker (../list-picker.tsx).
 */

import { defineComponent } from '../../../../kit/schema.ts';
import { choiceValue } from '../../../../values/option/choice-value.ts';
import { field } from '../../../field/field.schema.ts';
import { listProps } from '../list-props.ts';

export const singleSelect = defineComponent('SingleSelect', {
  ...field(choiceValue().nullable()),
  ...listProps,
});

/** A `when`'s view: its children, which its ista sends only while it is shown. */

import { uiOf } from '../../kit/ui.ts';
import { elementsOf, readsAsNothing } from '../children.ts';
import { when } from './when.schema.ts';

export const whenUi = uiOf(when, {
  view: ({ children }) => elementsOf(children),
  text: readsAsNothing,
});

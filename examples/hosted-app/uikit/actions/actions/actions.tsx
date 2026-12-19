/** Actions' view: its buttons in the kit's one actions row (actions-row.tsx). */

import { uiOf } from '../../kit/ui.ts';
import { readsAsNothing } from '../../layout/children.ts';
import { ActionsRow } from '../actions-row.tsx';
import { actions } from './actions.schema.ts';

export const actionsUi = uiOf(actions, {
  view: ({ justify, overflow, children }) => (
    <ActionsRow buttons={children} justify={justify._type} overflow={Number(overflow)} />
  ),
  text: readsAsNothing,
});

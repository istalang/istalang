/** A person's view: the name the platform's profiles give them (profiles.ts), by their id. */

import { useContext } from 'react';
import { uiOf } from '../../kit/ui.ts';
import { personName } from './person-name.schema.ts';
import { Profiles } from './profiles.ts';

function PersonNameView({ id }: { readonly id: string }) {
  return <span>{useContext(Profiles)(id)}</span>;
}

export const personNameUi = uiOf(personName, {
  view: ({ id }) => <PersonNameView id={id} />,
  text: ({ id }) => id,
});

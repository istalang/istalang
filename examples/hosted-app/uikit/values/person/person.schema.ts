/**
 * A person, by id (the contract's `PersonId`), which is what a component names a person by. The
 * platform's profiles give their name (content/avatar/profiles.ts); the app holds only ids. A type
 * of another package, so `istaType` carries no help for it: its own declaration
 * (ista/contract/people.ista) is where one would go.
 */

import { z } from 'zod';
import { istaType } from '../../kit/ista-types.ts';

export const personId = istaType('PersonId', '/lib/contract/people', z.string());

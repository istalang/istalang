/**
 * A person, by id (the contract's `PersonId`): what a component names a person by. The platform's
 * profiles give their name and photo (content/avatar/profiles.ts); the app never holds them.
 */

import { z } from 'zod';
import { istaType } from '../../kit/ista-types.ts';

export const personId = istaType('PersonId', '/lib/contract/people', z.string());

/**
 * The platform's profiles as its components read them: a person's name by their id. The app holds
 * only ids; the page provides the names (web/app.tsx), a drawing's `PersonName` reads them.
 */

import { createContext } from 'react';
import type { PersonId } from '../../bridge/contract.ts';

export const Profiles = createContext<(person: PersonId) => string>((person) => person);

/**
 * The platform's profiles as its components read them: a person's name by their id. The app holds
 * only ids; the page provides the names (web/app.tsx), a drawing's `PersonName` reads them.
 */

import { createContext } from 'react';
export const Profiles = createContext<(person: string) => string>((person) => person);

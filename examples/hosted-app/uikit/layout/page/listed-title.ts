/**
 * The title the platform lists a view under (its page's, its service's), as the kit's Page reads
 * it: a view's Page with no title of its own shows this one, so a page's title is written once, in
 * the app's registration. The platform provides it around each view it draws (web/app.tsx).
 */

import { createContext } from 'react';

export const ListedTitle = createContext<string | null>(null);

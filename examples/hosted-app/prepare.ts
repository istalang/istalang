/**
 * `npm run hosted-app:prepare`: builds each installed app into `build/<app>/`, which the backend
 * loads and the page bundles.
 */

import { join } from 'node:path';
import { buildApp } from './host/build/on-disk.ts';
import { INSTALLED } from './platform/installation/installed.ts';

for (const [app, folder] of Object.entries(INSTALLED)) {
  buildApp(join(import.meta.dirname, 'ista', folder), join(import.meta.dirname, 'build', app));
}

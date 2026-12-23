/**
 * `npm run hosted-app:prepare`: builds each installed app into `build/<app>/`, which the backend
 * loads and the page bundles.
 */

import { join } from 'node:path';
import { buildApp } from './host/build/on-disk.ts';
import { INSTALLED } from './platform/installation/installation.ts';

// Each build is a process of its own, so they run side by side.
await Promise.all(
  INSTALLED.map((app) =>
    buildApp(join(import.meta.dirname, 'ista', app), join(import.meta.dirname, 'build', app)),
  ),
);

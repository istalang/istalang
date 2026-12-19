/**
 * `npm run hosted-app:prepare`: builds the leave app into `build/`, which the backend loads and the
 * page bundles.
 */

import { join } from 'node:path';
import { buildApp } from './host/build/on-disk.ts';

buildApp(join(import.meta.dirname, 'ista/leave'), join(import.meta.dirname, 'build'));

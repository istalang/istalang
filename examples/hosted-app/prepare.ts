/**
 * `npm run hosted-app:prepare [-- <folder>]`: builds the leave app into `build/`
 * (bridge/program/node.ts `buildApp`), which the page, the backend and the scenario load, or into
 * `<folder>`, as a test builds its own.
 */

import { join } from 'node:path';
import { argv } from 'node:process';
import { buildApp, buildFolder } from './bridge/program/node.ts';

buildApp(join(import.meta.dirname, 'leave'), argv[2] ?? buildFolder);

/**
 * The app's build as the page bundles it: what `hosted-app:prepare` wrote into `build/`
 * (host/server/build-folder.ts), imported by Vite at bundle time, so the browser never fetches the
 * program. Globbed rather than imported by name, so the page type-checks before a build exists; a
 * page bundled without one fails as it loads, naming the script that makes it.
 */

import type { LiveProgram } from 'istalang/live';
import { type Build, buildOf } from '../world.ts';

const programs = import.meta.glob<LiveProgram>('../../build/whole.js', {
  eager: true,
  import: 'default',
});
const interfaces = import.meta.glob<unknown>('../../build/*.json', {
  eager: true,
  import: 'default',
});

function bundledBuild(): Build {
  const live = programs['../../build/whole.js'];
  const whole = interfaces['../../build/whole.json'];
  const wiring = interfaces['../../build/wiring.json'];
  if (live === undefined || whole === undefined || wiring === undefined) {
    throw new Error(
      'The page was bundled with no build of the app: run `npm run hosted-app:prepare`.',
    );
  }
  return buildOf(live, whole, wiring);
}

export const pageBuild: Build = bundledBuild();

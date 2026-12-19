/**
 * The page's entry: the installed apps' builds bundled in, each person's browser on the wall clock
 * and `localStorage`, the backend at the example's mount.
 */

import { realTime } from 'istalang/clock';
import type { LiveProgram } from 'istalang/live';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { INSTALLED, members } from './platform/installation/installation.ts';
import { App } from './platform/web/app.tsx';
import { connectPerson } from './platform/web/connect.ts';
import './platform/web/app.css';

const SEED_BYTES = 32;

// Each installed app's build, in `build/<app>/` (prepare.ts).
const modules = import.meta.glob<LiveProgram>('./build/*/app.js', {
  eager: true,
  import: 'default',
});
const builds = new Map(
  INSTALLED.map((app) => {
    const program = modules[`./build/${app}/app.js`];
    if (program === undefined) {
      throw new Error(
        `The page was bundled with ${app} unbuilt: run \`npm run hosted-app:prepare\`.`,
      );
    }
    return [app, { program }];
  }),
);

const root = document.querySelector('#root');
if (root === null) {
  throw new Error('index.html has no #root');
}
createRoot(root).render(
  <StrictMode>
    <App
      connect={(person) =>
        connectPerson(
          {
            api: '/hosted-app/api',
            builds,
            clock: realTime,
            seed: crypto.getRandomValues(new Uint8Array(SEED_BYTES)),
            storage: localStorage,
            failed: (instance, reason) => reportError(new Error(`${instance}: ${reason}`)),
          },
          person,
        )
      }
      people={members}
    />
  </StrictMode>,
);

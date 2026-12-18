/**
 * The page's entry: the app's build bundled in, a world of the browser's own (the wall clock, ids
 * counted from 1, a random seed), the backend over HTTP at the example's mount, and the
 * installation's people to pick from.
 */

import { realTime } from 'istalang/clock';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { httpTransport } from '../http/client.ts';
import { leaveInstallation } from '../server/installation.ts';
import { idCounter, type World } from '../world.ts';
import { App } from './app.tsx';
import { pageBuild } from './page-build.ts';
import './app.css';

const SEED_BYTES = 32;

const world: World = {
  build: pageBuild,
  clock: realTime,
  nextId: idCounter(),
  seed: crypto.getRandomValues(new Uint8Array(SEED_BYTES)),
};

const root = document.querySelector('#root');
if (root === null) {
  throw new Error('index.html has no #root');
}
createRoot(root).render(
  <StrictMode>
    <App
      people={leaveInstallation.people.members.map(({ person }) => person)}
      transport={httpTransport('/hosted-app/api')}
      world={world}
    />
  </StrictMode>,
);

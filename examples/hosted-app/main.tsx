/**
 * The page's entry, composing the bridge and the mock platform: the app's build bundled in, a world
 * of the browser's own (the wall clock, ids counted from 1, a random seed), the backend over HTTP at
 * the example's mount, and the installation's people to pick from.
 */

import { realTime } from 'istalang/clock';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { httpTransport } from './bridge/http/client.ts';
import { pageBuild } from './bridge/program/page.ts';
import { idCounter, type World } from './bridge/program/world.ts';
import { httpMe } from './platform/http/client.ts';
import { leaveInstallation } from './platform/installation.ts';
import { App } from './platform/web/app.tsx';
import './platform/web/app.css';

const SEED_BYTES = 32;
const API = '/hosted-app/api';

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
      me={httpMe(API)}
      people={leaveInstallation.people.members.map(({ person }) => person)}
      transport={httpTransport(API)}
      world={world}
    />
  </StrictMode>,
);

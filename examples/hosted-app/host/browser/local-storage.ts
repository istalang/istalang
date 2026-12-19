/**
 * A browser's instance store (`istalang/store`'s seam) over `localStorage`, so a person's views,
 * half-typed forms included, survive a reload. Keys are prefixed by the builds and the person, so new
 * builds start empty, filled again from the server, and never read other builds' snapshots.
 * It keeps no Definition: a browser deploys a built module, which writes none.
 */

import type { InstanceStore } from 'istalang/store';
import type { Build } from '../build/build.ts';

/** A store that forgets a view once its parent retired it. */
export interface BrowserStore extends InstanceStore {
  readonly forget: (instance: string) => void;
}

/** `person`'s store of the instances of `builds` in `storage`. */
export function localStorageStore(
  storage: Storage,
  builds: readonly Build[],
  person: string,
): BrowserStore {
  const prefix = `${builds.map(({ program }) => program.compiled.hash).join('+')}:${person}:`;
  const names = () =>
    Array.from({ length: storage.length }, (_, index) => storage.key(index) ?? '').flatMap((key) =>
      key.startsWith(prefix) ? [key.slice(prefix.length)] : [],
    );
  return {
    readDefinition: () => undefined,
    writeDefinition: () => {
      throw new Error('A browser deploys built modules, which write no Definition.');
    },
    readSnapshot: (name) => storage.getItem(prefix + name) ?? undefined,
    writeSnapshots: (snapshots) => {
      for (const [name, text] of snapshots) {
        storage.setItem(prefix + name, text);
      }
    },
    instances: names,
    forget: (name) => storage.removeItem(prefix + name),
  };
}

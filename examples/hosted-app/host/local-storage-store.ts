/**
 * A browser's instance store (`istalang/store`'s seam) over `localStorage`, so a person's views,
 * half-typed forms included, survive a reload. Keys are prefixed by the build and the person: a new
 * build starts from an empty store, which the link fills again from the server, rather than reading
 * snapshots of another program.
 *
 * - `localStorage` has no transactions, so a batch is written key by key: a crash amid one keeps
 *   some of it, as the directory store's does.
 * - It keeps no Definition: a host deploying a built module writes none, and a snapshot of
 *   another build is never read (the prefix).
 */

import type { InstanceStore } from 'istalang/store';
import type { Build } from './build.ts';

/** A store that can forget an instance, as a browser does once its view is retired. */
export interface ForgettingStore extends InstanceStore {
  readonly forget: (instance: string) => void;
}

/** `person`'s store of `build`'s instances in `storage`. */
export function localStorageStore(storage: Storage, build: Build, person: string): ForgettingStore {
  const prefix = `${build.program.compiled.hash}:${person}`;
  const instance = (name: string) => `${prefix}:instance:${name}`;
  const instances = `${prefix}:instance:`;
  return {
    readDefinition: () => undefined,
    writeDefinition: () => {
      throw new Error('A browser deploys built modules, which write no Definition.');
    },
    readSnapshot: (name) => storage.getItem(instance(name)) ?? undefined,
    writeSnapshots: (snapshots) => {
      for (const [name, text] of snapshots) {
        storage.setItem(instance(name), text);
      }
    },
    instances: () =>
      Array.from({ length: storage.length }, (_, index) => storage.key(index) ?? '').flatMap(
        (key) => (key.startsWith(instances) ? [key.slice(instances.length)] : []),
      ),
    forget: (name) => storage.removeItem(instance(name)),
  };
}

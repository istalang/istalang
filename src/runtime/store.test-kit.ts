import type { RemovableStore } from './store.ts';

/** What `store` keeps after writing `a` and `b` and removing `a`. */
export function storeRemovingOne(store: RemovableStore) {
  store.writeSnapshots(
    new Map([
      ['a', '{"a":1}'],
      ['b', '{"b":2}'],
    ]),
  );
  store.remove('a');
  return { kept: store.instances(), removed: store.readSnapshot('a') };
}

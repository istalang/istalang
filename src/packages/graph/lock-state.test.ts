/**
 * The lock a graph calls for, and a written lock's difference from it (proposal 18, Lockfile):
 * entries missing, left over, or changed, either because the pin differs or because the manifests
 * now write a source the pin no longer answers.
 */

import { describe, expect, it } from 'vitest';
import type { CopyPath } from '../../foundation/language/names/package-paths.ts';
import type { Lock, Locked } from '../lock.ts';
import type { PackageGraph } from './graph.ts';
import { lockOf, staleEntriesOf } from './lock-state.ts';
import { git, manifest, type Registry, resolveFully } from './packages.test-kit.ts';

const registry: Registry = new Map([
  ['forms#v1', manifest('github.com/owner/forms', '1.4.0')],
  ['forms#v2', manifest('github.com/owner/forms', '1.7.0')],
  ['router#main', manifest('github.com/owner/router', '2.0.0')],
]);

function graphOf(links: Parameters<typeof manifest>[2]): PackageGraph {
  const { resolution } = resolveFully(manifest('github.com/acme/app', '1.0.0', links), registry);
  if (resolution.kind !== 'resolved') {
    throw new Error('expected a graph');
  }
  return resolution.graph;
}

const graph = graphOf({ '/lib/forms': git('forms', 'v1'), '/lib/router': git('router') });
const current = lockOf(graph);

function edited(copy: string, change: (entry: Locked) => Locked): Lock {
  return new Map(
    [...current].map(([at, entry]) => [at, at === copy ? change(entry) : entry] as const),
  );
}

describe('lockOf', () => {
  it('gives each copy its name, version and pin', () => {
    expect(current.get('/lib/forms' as CopyPath)).toEqual({
      name: 'github.com/owner/forms',
      version: '1.4.0',
      source: {
        kind: 'git',
        url: 'forms',
        ref: 'v1',
        dir: '',
        commit: 'forms#v1',
        hash: 'hash of forms#v1',
      },
    });
  });
});

describe('staleEntriesOf', () => {
  it('finds nothing in the lock the graph calls for', () => {
    expect(staleEntriesOf(graph, current)).toEqual({ missing: [], extra: [], changed: [] });
  });

  it('finds entries missing and left over', () => {
    const fewer = new Map([...current].filter(([at]) => at !== '/lib/router'));
    const more = new Map([
      ...current,
      ['/lib/old' as CopyPath, current.get('/lib/forms' as CopyPath) as Locked],
    ]);
    expect(staleEntriesOf(graph, fewer)).toEqual({
      missing: ['/lib/router'],
      extra: [],
      changed: [],
    });
    expect(staleEntriesOf(graph, more)).toEqual({ missing: [], extra: ['/lib/old'], changed: [] });
  });

  it('finds an entry whose pin differs', () => {
    const lock = edited('/lib/forms', (entry) => ({
      ...entry,
      source: { ...entry.source, commit: 'other' } as Locked['source'],
    }));
    expect(staleEntriesOf(graph, lock).changed).toEqual(['/lib/forms']);
  });

  it('finds an entry whose link the manifest now writes at another ref', () => {
    const moved = graphOf({ '/lib/forms': git('forms', 'v2'), '/lib/router': git('router') });
    expect(staleEntriesOf(moved, current).changed).toEqual(['/lib/forms']);
  });
});

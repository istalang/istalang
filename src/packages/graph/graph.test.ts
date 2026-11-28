/**
 * The package graph against proposal 18's Resolution and Identity, over manifests in memory: copies
 * fetched round by round, chained overrides at the root only, symlinks and their faults, cycles
 * keyed by what was fetched rather than by name. A property over random graphs holds resolution to
 * the manifests alone, whatever order their links were written in.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  type CopyPath,
  mountsOf,
  rootCopy,
} from '../../foundation/language/names/package-paths.ts';
import type { Manifest, Source } from '../manifest.ts';
import { copyOf, type Known, type Resolution, resolveGraph } from './graph.ts';
import {
  folder,
  git,
  key,
  manifest,
  type Registry,
  resolveFully,
  symlink,
} from './packages.test-kit.ts';

const root = (links: Readonly<Record<string, Source>>) =>
  manifest('github.com/acme/app', '1.0.0', links);

const registry: Registry = new Map([
  ['forms#v1', manifest('github.com/owner/forms', '1.4.0')],
  ['forms#v2', manifest('github.com/owner/forms', '1.7.0', { '/lib/compat': git('compat') })],
  [
    'compat#main',
    manifest('github.com/owner/compat', '0.1.0', { '/lib/forms': git('forms', 'v1') }),
  ],
  [
    'router#main',
    manifest('github.com/owner/router', '2.0.0', {
      '/lib/forms': git('forms', 'v1'),
      '/lib/same': symlink('/lib/forms'),
    }),
  ],
  ['a#main', manifest('github.com/owner/a', '1.0.0', { '/lib/b': git('b') })],
  ['b#main', manifest('github.com/owner/b', '1.0.0', { '/lib/a': git('a') })],
  [
    'loop#main',
    manifest('github.com/owner/loop', '1.0.0', {
      '/lib/p': symlink('/lib/q'),
      '/lib/q': symlink('/lib/p'),
    }),
  ],
  ['chained#main', manifest('github.com/owner/chained', '1.0.0', { '/lib/x:/lib/y': git('a') })],
]);

function resolved(resolution: Resolution) {
  if (resolution.kind !== 'resolved') {
    throw new Error(`expected a graph, got ${JSON.stringify(resolution)}`);
  }
  return resolution.graph;
}

function errorsOf(resolution: Resolution) {
  return resolution.kind === 'invalid' ? resolution.errors : [];
}

const copy = (text: string) => text as CopyPath;

describe('resolution', () => {
  it('asks for each level of copies in turn until the graph resolves', () => {
    const { resolution, rounds } = resolveFully(
      root({ '/lib/router': git('router'), '/lib/forms': git('forms', 'v1') }),
      registry,
    );
    const graph = resolved(resolution);
    expect(rounds).toBe(3);
    expect([...graph.copies.keys()]).toEqual([
      '/lib/forms',
      '/lib/router',
      '/lib/router:/lib/forms',
    ]);
    expect(graph.copies.get(copy('/lib/router:/lib/forms'))?.site).toEqual({
      writtenIn: '/lib/router',
      key: key('/lib/forms'),
    });
  });

  it('asks again for a known copy whose pin no longer answers its link', () => {
    const { known } = resolveFully(root({ '/lib/forms': git('forms', 'v1') }), registry);
    const resolution = resolveGraph(root({ '/lib/forms': git('forms', 'v2') }), known);
    expect(resolution).toMatchObject({ kind: 'needs', fetch: [{ copy: '/lib/forms' }] });
  });

  it("replaces a dependency's link by the root's chained key", () => {
    const { resolution } = resolveFully(
      root({ '/lib/router': git('router'), '/lib/router:/lib/forms': git('forms', 'v2') }),
      registry,
    );
    const forms = resolved(resolution).copies.get(copy('/lib/router:/lib/forms'));
    expect(forms?.manifest.version).toBe('1.7.0');
    expect(forms?.site).toEqual({ writtenIn: rootCopy, key: key('/lib/router:/lib/forms') });
  });

  it('refuses an override that replaces no link, also one through a symlinked path', () => {
    const missing = resolveFully(
      root({ '/lib/router': git('router'), '/lib/router:/lib/none': git('forms') }),
      registry,
    );
    expect(errorsOf(missing.resolution)).toEqual([
      { kind: 'staleOverride', site: { writtenIn: rootCopy, key: key('/lib/router:/lib/none') } },
    ]);
    const throughSymlink = resolveFully(
      root({
        '/lib/router': git('router'),
        '/lib/alias': symlink('/lib/router'),
        '/lib/alias:/lib/forms': git('forms', 'v2'),
      }),
      registry,
    );
    expect(errorsOf(throughSymlink.resolution).map((error) => error.kind)).toEqual([
      'staleOverride',
    ]);
  });

  it("refuses a chained key in a dependency's manifest", () => {
    const { resolution } = resolveFully(root({ '/lib/chained': git('chained') }), registry);
    expect(errorsOf(resolution)).toEqual([
      {
        kind: 'chainedKeyInDependency',
        site: { writtenIn: '/lib/chained', key: key('/lib/x:/lib/y') },
      },
    ]);
  });
});

describe('symlinks', () => {
  it("resolve chains in the namespace that wrote them, a dependency's own included", () => {
    const { resolution } = resolveFully(
      root({
        '/lib/forms': git('forms', 'v1'),
        '/lib/router': git('router'),
        '/lib/router:/lib/forms': symlink('/lib/forms'),
      }),
      registry,
    );
    const graph = resolved(resolution);
    const [same] = mountsOf(key('/lib/same'));
    expect(same && copyOf(graph, copy('/lib/router'), same)).toBe('/lib/forms');
    expect(graph.copies.has(copy('/lib/router:/lib/forms'))).toBe(false);
    expect([...graph.aliases]).toEqual([
      ['/lib/router:/lib/forms', '/lib/forms'],
      ['/lib/router:/lib/same', '/lib/forms'],
    ]);
  });

  it('report a cycle once, at the link where it closes', () => {
    const { resolution } = resolveFully(
      root({ '/lib/a': symlink('/lib/b'), '/lib/b': symlink('/lib/a') }),
      registry,
    );
    const errors = errorsOf(resolution);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ kind: 'symlinkCycle', chain: ['/lib/a', '/lib/b'] });
  });

  it('report a link to itself, and a cycle inside a dependency, once each', () => {
    const own = resolveFully(root({ '/lib/a': symlink('/lib/a') }), registry);
    expect(errorsOf(own.resolution)).toMatchObject([{ kind: 'symlinkCycle', chain: ['/lib/a'] }]);
    const inside = resolveFully(root({ '/lib/loop': git('loop') }), registry);
    expect(errorsOf(inside.resolution)).toMatchObject([
      {
        kind: 'symlinkCycle',
        site: { writtenIn: '/lib/loop' },
        chain: ['/lib/loop:/lib/p', '/lib/loop:/lib/q'],
      },
    ]);
  });

  it('report a cycle once when other links lead into it', () => {
    const { resolution } = resolveFully(
      root({
        '/lib/a': symlink('/lib/b'),
        '/lib/b': symlink('/lib/a'),
        '/lib/c': symlink('/lib/a'),
      }),
      registry,
    );
    expect(errorsOf(resolution).map((error) => error.kind)).toEqual(['symlinkCycle']);
  });

  it('report a target that names no copy, and nothing for a symlink leading to it', () => {
    const { resolution } = resolveFully(
      root({ '/lib/a': symlink('/lib/none'), '/lib/b': symlink('/lib/a') }),
      registry,
    );
    expect(errorsOf(resolution)).toEqual([
      { kind: 'danglingSymlink', site: { writtenIn: rootCopy, key: key('/lib/a') } },
    ]);
  });
});

describe('cycles', () => {
  it('allow one package at two versions on a chain', () => {
    const { resolution } = resolveFully(root({ '/lib/forms': git('forms', 'v2') }), registry);
    expect([...resolved(resolution).copies.keys()]).toEqual([
      '/lib/forms',
      '/lib/forms:/lib/compat',
      '/lib/forms:/lib/compat:/lib/forms',
    ]);
  });

  it('refuse a chain that fetches one source twice', () => {
    const { resolution } = resolveFully(root({ '/lib/a': git('a') }), registry);
    expect(errorsOf(resolution)).toEqual([
      {
        kind: 'sourceCycle',
        site: { writtenIn: '/lib/a:/lib/b', key: key('/lib/a') },
        chain: ['/lib/a', '/lib/a:/lib/b', '/lib/a:/lib/b:/lib/a'],
      },
    ]);
  });
});

describe('path links', () => {
  const monorepo: Registry = new Map([
    [
      'mono#main:app',
      manifest('github.com/owner/mono/app', '1.0.0', { '/lib/shared': folder('../shared') }),
    ],
    ['mono#mono#main:shared', manifest('github.com/owner/mono/shared', '1.0.0')],
    ['escape#main', manifest('github.com/owner/escape', '1.0.0', { '/lib/up': folder('../up') })],
    ['shared', manifest('github.com/acme/shared', '1.0.0', { '/lib/util': folder('../util') })],
    ['util', manifest('github.com/acme/util', '1.0.0')],
  ]);

  it('of a dependency name its repository at the pinned commit, the folder joined', () => {
    const { resolution } = resolveFully(root({ '/lib/app': git('mono', 'main', 'app') }), monorepo);
    const shared = resolved(resolution).copies.get(copy('/lib/app:/lib/shared'));
    expect(shared?.source).toEqual({ kind: 'git', url: 'mono', ref: 'mono#main', dir: 'shared' });
  });

  it("of the root's own folder package stay folders of the root, joined", () => {
    const { resolution } = resolveFully(root({ '/mono/shared': folder('shared') }), monorepo);
    const util = resolved(resolution).copies.get(copy('/mono/shared:/lib/util'));
    expect(util?.source).toEqual({ kind: 'path', dir: 'util' });
  });

  it('refuse a folder climbing out of its repository', () => {
    const { resolution } = resolveFully(root({ '/lib/escape': git('escape') }), monorepo);
    expect(errorsOf(resolution)).toEqual([
      {
        kind: 'pathOutsideRepository',
        site: { writtenIn: copy('/lib/escape'), key: key('/lib/up') },
      },
    ]);
  });
});

describe('needs', () => {
  const links = { '/lib/router': git('router'), '/lib/router:/lib/forms': git('forms', 'v2') };

  it('names what is unknown, from the source the root writes, never the replaced one', () => {
    const known: Known = new Map();
    const first = resolveGraph(root(links), known);
    expect(first).toMatchObject({ kind: 'needs', fetch: [{ copy: '/lib/router' }] });
    const { known: after } = resolveFully(root({ '/lib/router': git('router') }), registry);
    const second = resolveGraph(
      root(links),
      new Map([...after].filter(([at]) => at === '/lib/router')),
    );
    expect(second).toMatchObject({
      kind: 'needs',
      fetch: [{ copy: '/lib/router:/lib/forms', source: { url: 'forms', ref: 'v2' } }],
    });
  });

  it('ignores known copies the links never reach', () => {
    const app = root({ '/lib/forms': git('forms', 'v1') });
    const { known } = resolveFully(app, registry);
    const extra: Known = new Map([...known, ...resolveFully(root(links), registry).known]);
    expect(resolveGraph(app, extra).kind).toBe('resolved');
  });

  it('stops at an error that more manifests could not undo, asking for nothing', () => {
    const { known } = resolveFully(root({ '/lib/chained': git('chained') }), registry);
    const resolution = resolveGraph(
      root({ '/lib/chained': git('chained'), '/lib/more': git('forms', 'v1') }),
      known,
    );
    expect(resolution.kind).toBe('invalid');
  });
});

describe('overrides', () => {
  it('chain through an overridden copy, the root replacing links at any depth', () => {
    const { resolution } = resolveFully(
      root({
        '/lib/forms': git('forms', 'v2'),
        '/lib/forms:/lib/compat': git('compat', 'main'),
        '/lib/forms:/lib/compat:/lib/forms': git('forms', 'v1'),
      }),
      registry,
    );
    const graph = resolved(resolution);
    const deepest = graph.copies.get(copy('/lib/forms:/lib/compat:/lib/forms'));
    expect(deepest?.source).toEqual(git('forms', 'v1'));
    expect(deepest?.site.writtenIn).toBe(rootCopy);
  });

  it('name a copy as the root writes it, whatever trailing slashes the keys carry', () => {
    const slashed = resolveFully(
      root({ '/lib/router/': git('router'), '/lib/router/:/lib/forms/': git('forms', 'v2') }),
      registry,
    );
    const plain = resolveFully(
      root({ '/lib/router': git('router'), '/lib/router:/lib/forms': git('forms', 'v2') }),
      registry,
    );
    expect([...resolved(slashed.resolution).copies.keys()]).toEqual([
      ...resolved(plain.resolution).copies.keys(),
    ]);
  });

  it('are stale when the copy they would replace is behind a symlink', () => {
    const { resolution } = resolveFully(
      root({
        '/lib/router': git('router'),
        '/lib/forms': git('forms', 'v1'),
        '/lib/router:/lib/forms': symlink('/lib/forms'),
        '/lib/router:/lib/forms:/lib/none': git('forms', 'v2'),
      }),
      registry,
    );
    expect(errorsOf(resolution).map((error) => error.kind)).toEqual(['staleOverride']);
  });
});

const packageNames = ['p0', 'p1', 'p2', 'p3'];
const refs = ['a', 'b'];

/** A registry of four packages at two refs, each linking up to two others, and a root. */
const randomGraphs = fc.record({
  links: fc.array(
    fc.array(fc.tuple(fc.constantFrom(...packageNames), fc.constantFrom(...refs)), {
      maxLength: 2,
    }),
    {
      minLength: packageNames.length * refs.length,
      maxLength: packageNames.length * refs.length,
    },
  ),
  roots: fc.array(fc.tuple(fc.constantFrom(...packageNames), fc.constantFrom(...refs)), {
    maxLength: 3,
  }),
  seed: fc.integer(),
});

function linksTo(targets: readonly (readonly [string, string])[]): Record<string, Source> {
  return Object.fromEntries(targets.map(([name, ref]) => [`/lib/${name}`, git(name, ref)]));
}

function shuffledLinks(target: Manifest, seed: number): Manifest {
  const entries = [...target.links];
  let state = seed;
  for (let index = entries.length - 1; index > 0; index -= 1) {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    const other = Math.abs(state) % (index + 1);
    [entries[index], entries[other]] = [entries[other] as never, entries[index] as never];
  }
  return { ...target, links: new Map(entries) };
}

describe('determinism', () => {
  it('depends on the manifests alone, not on the order of their links', () => {
    fc.assert(
      fc.property(randomGraphs, ({ links, roots, seed }) => {
        const entries = packageNames.flatMap((name, p) =>
          refs.map((ref, r): [string, Manifest] => [
            `${name}#${ref}`,
            manifest(
              `github.com/owner/${name}`,
              `1.${r}.0`,
              linksTo(links[p * refs.length + r] ?? []),
            ),
          ]),
        );
        const plain = new Map(entries);
        const shuffled = new Map(
          entries.map(([at, written]) => [at, shuffledLinks(written, seed)]),
        );
        const app = root(linksTo(roots));
        const first = resolveFully(app, plain).resolution;
        const second = resolveFully(shuffledLinks(app, seed + 1), shuffled).resolution;
        const copiesOf = (resolution: Resolution) =>
          resolution.kind === 'resolved' ? [...resolution.graph.copies.keys()] : resolution;
        expect(JSON.stringify(copiesOf(second))).toBe(JSON.stringify(copiesOf(first)));
      }),
    );
  });
});

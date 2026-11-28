/**
 * The sharing the package manager writes (proposal 18, Resolution): deep copies at caret-compatible
 * versions share the best copy, which the renames name. An existing sharing symlink whose copies
 * stopped being compatible is an error, and the root's own mounts are never shared away.
 */

import fc from 'fast-check';
import { satisfies } from 'semver';
import { describe, expect, it } from 'vitest';
import type { Manifest, Source } from '../manifest.ts';
import { resolveGraph } from './graph.ts';
import { git, manifest, type Registry, resolveFully, symlink } from './packages.test-kit.ts';
import { sharingOf, withoutSharing } from './sharing.ts';

/** A library linking `forms` at `ref`, as `name`. */
const library = (name: string, ref: string) =>
  manifest(`github.com/owner/${name}`, '1.0.0', { '/lib/forms': git('forms', ref) });

const registry: Registry = new Map([
  ['forms#v1.4', manifest('github.com/owner/forms', '1.4.0')],
  ['forms#v1.7', manifest('github.com/owner/forms', '1.7.0')],
  ['forms#v2', manifest('github.com/owner/forms', '2.0.0')],
  ['forms#v0.3', manifest('github.com/owner/forms', '0.3.0')],
  ['forms#v0.4', manifest('github.com/owner/forms', '0.4.0')],
  ['forms#v0.0.3', manifest('github.com/owner/forms', '0.0.3')],
  ['forms#v0.0.4', manifest('github.com/owner/forms', '0.0.4')],
  ['other#v1.9', manifest('github.com/owner/other', '1.9.0')],
  [
    'stranger#main',
    manifest('github.com/owner/stranger', '1.0.0', { '/lib/forms': git('other', 'v1.9') }),
  ],
  ['old#main', library('old', 'v1.4')],
  ['new#main', library('new', 'v1.7')],
  ['major#main', library('major', 'v2')],
  ['zero3#main', library('zero3', 'v0.3')],
  ['zero4#main', library('zero4', 'v0.4')],
  ['tiny3#main', library('tiny3', 'v0.0.3')],
  ['tiny4#main', library('tiny4', 'v0.0.4')],
  ['forms#v1.5', manifest('github.com/owner/forms', '1.5.0')],
  [
    'middle#v1.0',
    manifest('github.com/owner/middle', '1.0.0', { '/lib/forms': git('forms', 'v1.7') }),
  ],
  [
    'middle#v1.1',
    manifest('github.com/owner/middle', '1.1.0', { '/lib/forms': git('forms', 'v1.5') }),
  ],
  [
    'upper#main',
    manifest('github.com/owner/upper', '1.0.0', { '/lib/middle': git('middle', 'v1.0') }),
  ],
  [
    'lower#main',
    manifest('github.com/owner/lower', '1.0.0', { '/lib/middle': git('middle', 'v1.1') }),
  ],
  [
    'deep#main',
    manifest('github.com/owner/deep', '1.0.0', { '/lib/middle': git('middle', 'v1.0') }),
  ],
  ['x#v1.0', manifest('github.com/owner/x', '1.0.0', { '/lib/y': git('y', 'v1.9') })],
  ['x#v1.9', manifest('github.com/owner/x', '1.9.0')],
  ['y#v1.0', manifest('github.com/owner/y', '1.0.0', { '/lib/x': git('x', 'v1.9') })],
  ['y#v1.9', manifest('github.com/owner/y', '1.9.0')],
  ['crossX#main', manifest('github.com/owner/cross-x', '1.0.0', { '/lib/x': git('x', 'v1.0') })],
  ['crossY#main', manifest('github.com/owner/cross-y', '1.0.0', { '/lib/y': git('y', 'v1.0') })],
]);

function share(links: Readonly<Record<string, Source>>) {
  const current = manifest('github.com/acme/app', '1.0.0', links);
  const { resolution, known } = resolveFully(withoutSharing(current), registry);
  if (resolution.kind !== 'resolved') {
    throw new Error('expected a graph');
  }
  return { sharing: sharingOf(resolution.graph, current), known, current };
}

function sharedLinks(links: Readonly<Record<string, Source>>) {
  const { sharing } = share(links);
  return sharing.kind === 'shared' ? sharing : undefined;
}

describe('sharingOf', () => {
  it('shares the lower of two compatible deep copies to the higher', () => {
    const shared = sharedLinks({ '/lib/old': git('old'), '/lib/new': git('new') });
    expect(shared?.renamed).toEqual([{ from: '/lib/old:/lib/forms', to: '/lib/new:/lib/forms' }]);
    expect([...(shared?.links ?? [])]).toEqual([
      ['/lib/old:/lib/forms', { kind: 'symlink', path: '/lib/new:/lib/forms' }],
    ]);
  });

  it('shares nothing across majors, nor across 0.x minors', () => {
    expect(sharedLinks({ '/lib/old': git('old'), '/lib/major': git('major') })?.renamed).toEqual(
      [],
    );
    expect(
      sharedLinks({ '/lib/zero3': git('zero3'), '/lib/zero4': git('zero4') })?.renamed,
    ).toEqual([]);
  });

  it('shares no two 0.0.x patches, as caret rules say', () => {
    expect(
      sharedLinks({ '/lib/tiny3': git('tiny3'), '/lib/tiny4': git('tiny4') })?.renamed,
    ).toEqual([]);
  });

  it("prefers the root's own mount at the highest version, and never shares it away", () => {
    const shared = sharedLinks({
      '/lib/forms': git('forms', 'v1.7'),
      '/lib/old': git('old'),
      '/lib/new': git('new'),
    });
    expect(shared?.renamed).toEqual([
      { from: '/lib/new:/lib/forms', to: '/lib/forms' },
      { from: '/lib/old:/lib/forms', to: '/lib/forms' },
    ]);
  });

  it('keeps a compatible sharing symlink already written, renaming nothing for it', () => {
    const shared = sharedLinks({
      '/lib/old': git('old'),
      '/lib/new': git('new'),
      '/lib/old:/lib/forms': symlink('/lib/new:/lib/forms'),
    });
    expect(shared?.renamed).toEqual([]);
    expect([...(shared?.links.keys() ?? [])]).toEqual(['/lib/old:/lib/forms']);
  });

  it('keeps a sharing symlink to a lower version of the same major, as compatible', () => {
    const shared = sharedLinks({
      '/lib/old': git('old'),
      '/lib/new': git('new'),
      '/lib/new:/lib/forms': symlink('/lib/old:/lib/forms'),
    });
    expect(shared?.renamed).toEqual([]);
    expect([...(shared?.links.keys() ?? [])]).toEqual(['/lib/new:/lib/forms']);
  });

  it('refuses a sharing symlink whose copies are no longer compatible', () => {
    const { sharing } = share({
      '/lib/old': git('old'),
      '/lib/major': git('major'),
      '/lib/old:/lib/forms': symlink('/lib/major:/lib/forms'),
    });
    expect(sharing).toMatchObject({ kind: 'invalid', errors: [{ kind: 'incompatibleSymlink' }] });
  });

  it('shares to a higher compatible copy deeper down, when nothing above it can be shared', () => {
    expect(sharedLinks({ '/lib/old': git('old'), '/lib/deep': git('deep') })?.renamed).toEqual([
      { from: '/lib/old:/lib/forms', to: '/lib/deep:/lib/middle:/lib/forms' },
    ]);
  });

  it("shares two packages each nested under the other one's lower copy", () => {
    expect(sharedLinks({ '/lib/p': git('crossX'), '/lib/q': git('crossY') })?.renamed).toEqual([
      { from: '/lib/p:/lib/x', to: '/lib/q:/lib/y:/lib/x' },
    ]);
  });

  it('never shares to a copy a shallower sharing then drops', () => {
    const { sharing, known, current } = share({
      '/lib/old': git('old'),
      '/lib/upper': git('upper'),
      '/lib/lower': git('lower'),
    });
    expect(sharing).toMatchObject({
      kind: 'shared',
      renamed: [
        { from: '/lib/old:/lib/forms', to: '/lib/lower:/lib/middle:/lib/forms' },
        { from: '/lib/upper:/lib/middle', to: '/lib/lower:/lib/middle' },
      ],
    });
    const links = sharing.kind === 'shared' ? sharing.links : new Map();
    const written: Manifest = { ...current, links: new Map([...current.links, ...links]) };
    const resolution = resolveGraph(written, known);
    const graph = resolution.kind === 'resolved' ? resolution.graph : undefined;
    for (const { to } of sharing.kind === 'shared' ? sharing.renamed : []) {
      expect(graph?.copies.has(to), to).toBe(true);
    }
  });

  it('gives links that resolve once written into the root', () => {
    const { sharing, known, current } = share({ '/lib/old': git('old'), '/lib/new': git('new') });
    const links = sharing.kind === 'shared' ? sharing.links : new Map();
    const written: Manifest = {
      ...current,
      links: new Map([...withoutSharing(current).links, ...links]),
    };
    const resolution = resolveGraph(written, known);
    expect(resolution.kind).toBe('resolved');
  });
});

describe('sharingOf over random roots', () => {
  const versions = ['v1.4', 'v1.7', 'v2', 'v0.3', 'v0.4'];
  const libraries = [
    'old',
    'new',
    'major',
    'zero3',
    'zero4',
    'upper',
    'lower',
    'deep',
    'crossX',
    'crossY',
  ];
  const roots = fc.record({
    libraries: fc.uniqueArray(fc.constantFrom(...libraries), { minLength: 1 }),
    own: fc.option(fc.constantFrom(...versions), { nil: undefined }),
  });

  const linksOf = ({
    libraries: chosen,
    own,
  }: {
    libraries: string[];
    own: string | undefined;
  }) => ({
    ...Object.fromEntries(chosen.map((name) => [`/lib/${name}`, git(name)])),
    ...(own === undefined ? {} : { '/lib/forms': git('forms', own) }),
  });

  it('is the same whatever order the links are written in', () => {
    fc.assert(
      fc.property(roots, (chosen) => {
        const links = Object.entries(linksOf(chosen));
        const forward = share(Object.fromEntries(links)).sharing;
        const backward = share(Object.fromEntries(links.toReversed())).sharing;
        expect(JSON.stringify(backward)).toBe(JSON.stringify(forward));
      }),
    );
  });

  /** The root with its sharing written in, its graph, and the sharing judged on it afresh. */
  function written(chosen: Parameters<typeof linksOf>[0]) {
    const { sharing, current } = share(linksOf(chosen));
    if (sharing.kind !== 'shared') {
      throw new Error('no sharing written yet');
    }
    const manifestWith: Manifest = {
      ...current,
      links: new Map([...withoutSharing(current).links, ...sharing.links]),
    };
    const { resolution } = resolveFully(manifestWith, registry);
    const { resolution: unshared } = resolveFully(withoutSharing(manifestWith), registry);
    if (resolution.kind !== 'resolved' || unshared.kind !== 'resolved') {
      throw new Error('the graph resolves, with and without the sharing');
    }
    return {
      sharing,
      graph: resolution.graph,
      again: sharingOf(unshared.graph, manifestWith),
    };
  }

  it('writes links that resolve and leave no compatible deep copies', () => {
    fc.assert(
      fc.property(roots, (chosen) => {
        const { graph } = written(chosen);
        const deep = [...graph.copies].filter(([path]) => path.includes(':'));
        for (const [path, copy] of deep) {
          for (const [other, candidate] of graph.copies) {
            const shares =
              other !== path &&
              candidate.manifest.name === copy.manifest.name &&
              satisfies(candidate.manifest.version, `^${copy.manifest.version}`);
            expect(shares, `${path} could still share ${other}`).toBe(false);
          }
        }
      }),
    );
  });

  it('renames every copy to a copy the written graph still holds', () => {
    fc.assert(
      fc.property(roots, (chosen) => {
        const { sharing, graph } = written(chosen);
        for (const { from, to } of sharing.renamed) {
          expect(graph.copies.has(to), `${from} → ${to}`).toBe(true);
          expect(graph.aliases.get(from), from).toBe(to);
        }
      }),
    );
  });

  it('is its own fixed point: judged again on what it wrote, nothing is renamed', () => {
    fc.assert(
      fc.property(roots, (chosen) => {
        const { sharing, again } = written(chosen);
        expect(again).toMatchObject({ kind: 'shared', renamed: [] });
        expect(again.kind === 'shared' ? [...again.links] : []).toEqual([...sharing.links]);
      }),
    );
  });

  it('keeps apart copies of different packages, whatever their versions', () => {
    const shared = sharedLinks({ '/lib/new': git('new'), '/lib/stranger': git('stranger') });
    expect(shared?.renamed).toEqual([]);
  });
});

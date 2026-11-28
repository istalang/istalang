/**
 * Manifests and a registry of fetched packages in memory, for the package graph's tests. A Git
 * source is fetched by its URL and ref, and its pin's commit is that pair, so two links reach one
 * fetched identity exactly when they name the same repository at the same ref. `resolveFully`
 * drives resolution as the package manager does: it answers every `needs` from the registry
 * until the graph resolves or is invalid.
 */

import {
  type CopyPath,
  type LinkKey,
  linkKeyOf,
} from '../../foundation/language/names/package-paths.ts';
import type { Pinned } from '../lock.ts';
import {
  type FetchedSource,
  type Manifest,
  packageNameOf,
  type Source,
  versionOf,
} from '../manifest.ts';
import { type Known, type KnownCopy, type Resolution, resolveGraph } from './graph.ts';

/** `text` as a link key, which the test must spell correctly. */
export function key(text: string): LinkKey {
  const reading = linkKeyOf(text);
  if (reading.kind !== 'key') {
    throw new Error(`not a link key: ${text}`);
  }
  return reading.key;
}

/** A Git source, its package in `dir` of the repository. */
export function git(url: string, ref = 'main', dir = ''): Source {
  return { kind: 'git', url, ref, dir };
}

/** A folder of the root's repository. */
export function folder(dir: string): Source {
  return { kind: 'path', dir };
}

/** A symlink to `path`. */
export function symlink(path: string): Source {
  return { kind: 'symlink', path: key(path) };
}

/** A manifest of `name` at `version`, with `links` by key text. */
export function manifest(
  name: string,
  version: string,
  links: Readonly<Record<string, Source>> = {},
): Manifest {
  const packageName = packageNameOf(name);
  const packageVersion = versionOf(version);
  if (packageName === undefined || packageVersion === undefined) {
    throw new Error(`not a package: ${name}@${version}`);
  }
  return {
    name: packageName,
    version: packageVersion,
    ista: '^0.1',
    license: 'MIT',
    description: '',
    authors: [],
    keywords: [],
    homepage: undefined,
    programs: new Map(),
    links: new Map(Object.entries(links).map(([text, source]) => [key(text), source])),
  };
}

/** The packages a registry holds, by `url#ref`, `url#ref:dir` for a folder, or a root folder. */
export type Registry = ReadonlyMap<string, Manifest>;

/** What fetching `source` pins. */
function pinOf(source: FetchedSource): Pinned {
  return source.kind === 'git'
    ? {
        ...source,
        commit: `${source.url}#${source.ref}`,
        hash: `hash of ${source.url}#${source.ref}`,
      }
    : source;
}

/** The manifest the registry holds for `source`. */
function fetchFrom(registry: Registry, source: FetchedSource): Manifest {
  const place = source.kind === 'git' ? `${source.url}#${source.ref}` : source.dir;
  const found = registry.get(
    source.kind === 'git' && source.dir !== '' ? `${place}:${source.dir}` : place,
  );
  if (found === undefined) {
    throw new Error(`nothing to fetch at ${JSON.stringify(source)}`);
  }
  return found;
}

/** The resolution of `root`, every copy it needs fetched from `registry`, and the rounds it took. */
export function resolveFully(
  root: Manifest,
  registry: Registry,
): { readonly resolution: Resolution; readonly rounds: number; readonly known: Known } {
  const known = new Map<CopyPath, KnownCopy>();
  for (let rounds = 1; ; rounds += 1) {
    const resolution = resolveGraph(root, known);
    if (resolution.kind !== 'needs') {
      return { resolution, rounds, known };
    }
    for (const { copy, source } of resolution.fetch) {
      known.set(copy, { manifest: fetchFrom(registry, source), pinned: pinOf(source) });
    }
  }
}

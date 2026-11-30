/**
 * Git, as the package manager reaches repositories (proposal 18, Vendoring): the system `git`, so
 * the user's credentials, SSH keys and proxies apply, run as a process with its arguments passed
 * apart, never through a shell.
 *
 * Every URL and ref may come from a manifest someone else wrote, so the trust boundary is here:
 * - Git itself enforces which transports run, by its protocol allow-list: HTTPS and SSH, and local
 *   repositories (`file://`) only for a repository the root's manifest names, never one only a
 *   dependency names, so no dependency makes the user's git read their private repositories or run
 *   a remote helper. A dependency's `Path` link names its own repository, so it shares that trust.
 *   Redirects are held to the same list.
 * - A URL or ref starting with `-` would be read as an option, so it is refused.
 * - Git may ask for credentials only for a repository the root names: a host only a dependency
 *   names gets no prompt to phish with.
 * How a URL reads, with a scheme, scp-like or a bare host, is packages/remote-urls.ts's.
 *
 * A commit is fetched into a bare repository of its own, named by `--git-dir` so no inherited
 * `GIT_DIR` redirects it, and read from its object store, never checked out: no hook, filter or
 * line-ending conversion touches the bytes, and a symbolic link stays an entry the caller judges.
 * That repository is thrown away once read, so git's automatic maintenance after a fetch is off.
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { env } from 'node:process';
import { prerelease, rsort, valid } from 'semver';
import { isFullCommit } from '../../../../packages/lock.ts';
import { fetchedUrlOf } from '../../../../packages/remote-urls.ts';
import { PackageError } from './package-error.ts';

/** How far a remote is trusted: whether the root names the repository, or only a dependency does. */
export interface Remote {
  readonly url: string;
  /** Whether the root's own manifest names this URL, so it may be local and git may prompt for it. */
  readonly namedByRoot: boolean;
  /** Whether every remote may be a local repository, as tests reach theirs (`file://`). */
  readonly localRepositories: boolean;
}

/** One entry of a commit's tree: a file, an executable, a symbolic link or a submodule. */
export interface TreeEntry {
  readonly mode: string;
  readonly path: string;
  readonly object: string;
}

/** A Git file mode that marks a symbolic link. */
export const symlinkMode = '120000';

const commitName = /^[0-9a-f]{7,40}$/u;
/** A server's answer to a fetch by commit name it doesn't serve, which a fetch of its refs may. */
const unservedCommit =
  /not our ref|unadvertised object|couldn't find remote ref|no such remote ref/iu;
/** What one `git` call may write: a batch of a package's files. */
const largestOutput = 1_073_741_824;
const lineFeed = 0x0a;
/** How many files one `cat-file` call reads. */
const objectsPerRead = 64;
const peeled = '^{}';
/** Git's switch for asking at the terminal for credentials, which a dependency's host never gets. */
const noPrompt = 'GIT_TERMINAL_PROMPT';

/** The URL `git` is given for a manifest's `url`; refused when git would read it as an option. */
function remoteUrlOf(url: string): string {
  if (url === '' || url.startsWith('-')) {
    throw new PackageError(`'${url}' is no repository URL the package manager fetches.`);
  }
  return fetchedUrlOf(url);
}

function checkedRef(ref: string): string {
  if (ref === '' || ref.startsWith('-')) {
    throw new PackageError(`'${ref}' is no Git ref the package manager resolves.`);
  }
  return ref;
}

/** Runs `git` for `remote` with `args`; its output, or a PackageError carrying its stderr. */
function git(
  remote: Remote,
  args: readonly string[],
  options: { readonly input?: Buffer } = {},
): Buffer {
  const local = remote.namedByRoot || remote.localRepositories;
  const protocols = ['https', 'ssh', ...(local ? ['file'] : [])];
  try {
    return execFileSync(
      'git',
      [
        '-c',
        'protocol.allow=never',
        '-c',
        'maintenance.auto=false',
        ...protocols.flatMap((protocol) => ['-c', `protocol.${protocol}.allow=always`]),
        ...args,
      ],
      {
        input: options.input,
        maxBuffer: largestOutput,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: remote.namedByRoot ? env : { ...env, [noPrompt]: '0' },
      },
    );
  } catch (error) {
    const stderr = (error as { stderr?: Buffer }).stderr?.toString().trim();
    throw new PackageError(`git ${args[0] ?? ''} failed${stderr ? `: ${stderr}` : '.'}`, {
      cause: error,
    });
  }
}

/** A remote's refs, by full name, peeled tags by their own name; `HEAD`'s branch as `HEAD`. */
function remoteRefs(remote: Remote): ReadonlyMap<string, string> {
  const listed = git(remote, ['ls-remote', '--symref', remoteUrlOf(remote.url)]).toString();
  const refs = new Map<string, string>();
  for (const [object = '', name = ''] of listed.split('\n').map((line) => line.split('\t'))) {
    if (object.startsWith('ref: ')) {
      refs.set('HEAD', object.slice('ref: '.length));
    } else if (name.endsWith(peeled)) {
      refs.set(name.slice(0, -peeled.length), object);
    } else if (name !== '' && !refs.has(name)) {
      refs.set(name, object);
    }
  }
  return refs;
}

/**
 * The commit `ref` names at `remote` now: a tag, then a branch of that name; a commit name stands
 * for itself, resolved when it is fetched.
 */
export function commitOf(remote: Remote, ref: string): string {
  if (isFullCommit(checkedRef(ref))) {
    return ref;
  }
  const refs = remoteRefs(remote);
  const named = refs.get(`refs/tags/${ref}`) ?? refs.get(`refs/heads/${ref}`);
  if (named !== undefined) {
    return named;
  }
  if (commitName.test(ref)) {
    return ref;
  }
  throw new PackageError(`${remote.url} has no tag, branch or commit '${ref}'.`);
}

/**
 * The ref `ista add` writes when none is given: the latest stable semver tag, as Cargo and npm
 * take one, else the default branch.
 */
export function defaultRefOf(remote: Remote): string {
  const refs = remoteRefs(remote);
  const stable = new Map<string, string>();
  for (const name of refs.keys()) {
    const tag = name.startsWith('refs/tags/') ? name.slice('refs/tags/'.length) : undefined;
    const version = tag === undefined ? null : valid(tag);
    if (tag !== undefined && version !== null && prerelease(version) === null) {
      stable.set(version, tag);
    }
  }
  const [latest] = rsort([...stable.keys()]);
  if (latest !== undefined) {
    return stable.get(latest) ?? latest;
  }
  const head = refs.get('HEAD');
  if (head?.startsWith('refs/heads/') === true) {
    return head.slice('refs/heads/'.length);
  }
  throw new PackageError(`${remote.url} has no stable semver tag and no default branch.`);
}

/** A commit fetched into a repository of its own, read until `dispose`. */
export interface FetchedCommit {
  /** The commit's full name. */
  readonly commit: string;
  /** The entries of its tree under `dir`, paths relative to `dir`. */
  readonly entries: (dir: string) => readonly TreeEntry[];
  /** The bytes of the objects named, in order. */
  readonly read: (objects: readonly string[]) => readonly Uint8Array[];
  readonly dispose: () => void;
}

/** `commit` of `remote` (a full or shortened name), fetched; the caller disposes of it. */
export function fetchCommit(remote: Remote, commit: string): FetchedCommit {
  const url = remoteUrlOf(remote.url);
  const repository = mkdtempSync(join(tmpdir(), 'ista-fetch-'));
  const inRepository = (args: readonly string[], input?: Buffer) =>
    git(remote, [`--git-dir=${repository}`, ...args], input === undefined ? {} : { input });
  try {
    inRepository(['init', '-q', '--bare']);
    fetchInto(inRepository, url, checkedRef(commit));
    const full = inRepository(['rev-parse', '--verify', '-q', `${commit}^{commit}`])
      .toString()
      .trim();
    return {
      commit: full,
      entries: (dir) => treeEntries(inRepository, full, dir),
      read: (objects) => readObjects(inRepository, objects),
      dispose: () => rmSync(repository, { recursive: true, force: true }),
    };
  } catch (error) {
    rmSync(repository, { recursive: true, force: true });
    throw error instanceof PackageError
      ? new PackageError(`can't fetch ${remote.url} at ${commit}: ${error.message}`, {
          cause: error,
        })
      : error;
  }
}

/**
 * Fetches `commit` by name, the one commit alone. A shortened name, or a full one the server won't
 * serve by name, is found among the branches and tags instead; any other failure is the error.
 */
function fetchInto(run: (args: readonly string[]) => Buffer, url: string, commit: string): void {
  const byRefs = () =>
    run(['fetch', '-q', '--no-tags', url, '+refs/heads/*:refs/h/*', '+refs/tags/*:refs/t/*']);
  if (!isFullCommit(commit)) {
    byRefs();
    return;
  }
  try {
    run(['fetch', '-q', '--depth=1', '--no-tags', url, commit]);
  } catch (error) {
    if (!(error instanceof PackageError && unservedCommit.test(error.message))) {
      throw error;
    }
    byRefs();
  }
}

function treeEntries(
  run: (args: readonly string[]) => Buffer,
  commit: string,
  dir: string,
): readonly TreeEntry[] {
  const prefix = dir === '' ? '' : `${dir}/`;
  const listed = run([
    'ls-tree',
    '-r',
    '-z',
    '--full-tree',
    commit,
    ...(dir === '' ? [] : ['--', dir]),
  ]);
  return listed
    .toString()
    .split('\0')
    .flatMap((line) => {
      const tab = line.indexOf('\t');
      const [mode, , object] = line.slice(0, tab).split(' ');
      const path = line.slice(tab + 1);
      return tab < 0 || mode === undefined || object === undefined || !path.startsWith(prefix)
        ? []
        : [{ mode, object, path: path.slice(prefix.length) }];
    });
}

/** The objects named, read through `git cat-file --batch`, whose framing gives each its size. */
function readObjects(
  run: (args: readonly string[], input?: Buffer) => Buffer,
  objects: readonly string[],
): readonly Uint8Array[] {
  const read: Uint8Array[] = [];
  // In batches, so no one call holds a whole repository's files at once.
  for (let start = 0; start < objects.length; start += objectsPerRead) {
    read.push(...readBatch(run, objects.slice(start, start + objectsPerRead)));
  }
  return read;
}

function readBatch(
  run: (args: readonly string[], input?: Buffer) => Buffer,
  objects: readonly string[],
): readonly Uint8Array[] {
  const output = run(['cat-file', '--batch'], Buffer.from(`${objects.join('\n')}\n`));
  const read: Uint8Array[] = [];
  let at = 0;
  for (const object of objects) {
    const header = output.indexOf(lineFeed, at);
    const [, type, size] = output.subarray(at, header).toString().split(' ');
    if (type !== 'blob' || size === undefined) {
      throw new PackageError(`object ${object} is no file.`);
    }
    const start = header + 1;
    const end = start + Number(size);
    read.push(new Uint8Array(output.subarray(start, end)));
    at = end + 1;
  }
  return read;
}

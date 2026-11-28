/**
 * How a Git remote's URL reads (proposal 18, `name` and Fetching): the one home of its forms, for the
 * URL `git` is given and for the package name a URL gives.
 *
 * - With a scheme (`https://host/o/r`, `ssh://git@host/o/r`), it is a URL as written.
 * - In the scp-like form Git takes for SSH (`git@host:o/r`), it is a host and a path.
 * - With neither (`github.com/o/r`), it names a host, and is fetched over HTTPS.
 */

import { type PackageName, packageNameOf } from './manifest.ts';

/** A remote URL read into its form: with a scheme, scp-like, or a bare host and path. */
type RemoteForm =
  | { readonly kind: 'url'; readonly address: string }
  | { readonly kind: 'scp'; readonly address: string }
  | { readonly kind: 'bare'; readonly address: string };

/** `user@host:path`, the scp-like form Git takes for SSH. */
const scpRemote = /^[^/@:]+@(?<host>[^/:]+):(?<path>.+)$/u;
/** A URL's scheme and user, `https://` or `ssh://git@`. */
const scheme = /^[a-z][a-z0-9+.-]*:\/\/(?:[^/@]+@)?/u;
const trailingSlash = /\/$/u;
const gitSuffix = /\.git$/u;

/** `url` read into its form, each with the host and path it names. */
function formOf(url: string): RemoteForm {
  const scp = scpRemote.exec(url)?.groups;
  if (scp?.host !== undefined && scp.path !== undefined) {
    return { kind: 'scp', address: `${scp.host}/${scp.path}` };
  }
  return scheme.test(url)
    ? { kind: 'url', address: url.replace(scheme, '') }
    : { kind: 'bare', address: url };
}

/** The URL `git` is given for `url`: as written, or over HTTPS when it names only a host. */
export function fetchedUrlOf(url: string): string {
  return formOf(url).kind === 'bare' ? `https://${url}` : url;
}

/**
 * The package name a remote's URL gives (`https://github.com/o/r.git`, `git@github.com:o/r`,
 * `ssh://git@github.com/o/r`): its host and path, without a scheme, a user or `.git`; undefined
 * when that is no package name.
 */
export function packageNameOfRemote(url: string): PackageName | undefined {
  const { address } = formOf(url);
  return packageNameOf(address.replace(trailingSlash, '').replace(gitSuffix, ''));
}

/**
 * The diagnostics of packages (proposal 18): what is wrong with a manifest's or lockfile's values
 * beyond their types, and with the links a resolved graph reads. Each is reported at the code that
 * wrote the offending part (manifest-check.ts).
 */

import { defineDiagnostics } from '../../foundation/diagnostics/catalog.ts';

export const packageDiagnostics = defineDiagnostics('packages', {
  noManifest: {
    code: 6000,
    message: () => 'A manifest exports `const package = Package: …` (`/std/package`).',
  },
  wrongValue: {
    code: 6001,
    message: (expected: string) => `Expected ${expected} here.`,
  },
  invalidName: {
    code: 6002,
    message: (name: string) =>
      `'${name}' is no package name: write its Git address, host/owner/repo with a dotted host.`,
  },
  invalidVersion: {
    code: 6003,
    message: (version: string) => `'${version}' is no semantic version, such as 1.4.2.`,
  },
  invalidToolchainRange: {
    code: 6004,
    message: (range: string) => `'${range}' is no semver range of toolchains, such as ^0.1.`,
  },
  unsupportedToolchain: {
    code: 6005,
    message: (range: string, version: string) =>
      `This package builds with ista ${range}, which excludes the running ${version}.`,
  },
  invalidProgramName: {
    code: 6006,
    message: (name: string) =>
      `'${name}' is no program name: it is not empty, holds no '/' and doesn't end in '.ista'.`,
  },
  invalidProgramEntry: {
    code: 6007,
    message: (entry: string) => `'${entry}' is no module of this package: write /pkg/<path>.`,
  },
  malformedLinkKey: {
    code: 6008,
    message: (key: string) =>
      `'${key}' is no mount: write /<root>/<name>, at the root also mounts chained by ':'.`,
  },
  reservedLinkKey: {
    code: 6009,
    message: (key: string) => `'${key}' mounts under a reserved root: /std, /pkg or /ista.`,
  },
  nonStdImport: {
    code: 6010,
    message: (module: string) => `This module imports only from /std, not from ${module}.`,
  },
  noLock: {
    code: 6011,
    message: () => 'A lockfile exports `const lock = Lock: …` (`/std/package`).',
  },
  invalidCopyPath: {
    code: 6012,
    message: (path: string) => `'${path}' names no package copy.`,
  },
  chainedKeyInDependency: {
    code: 6013,
    message: (key: string) =>
      `'${key}' chains mounts, which only the root's manifest may, to override a deep link.`,
  },
  staleOverride: {
    code: 6014,
    message: (key: string) => `'${key}' overrides a link that the package it chains through lacks.`,
  },
  danglingSymlink: {
    code: 6015,
    message: (key: string) => `'${key}' links to a path that names no package.`,
  },
  incompatibleSymlink: {
    code: 6016,
    message: (key: string) =>
      `'${key}' shares a copy of an incompatible version of its package: link it to a copy of its own.`,
  },
  symlinkCycle: {
    code: 6017,
    message: (key: string, chain: readonly string[]) =>
      `'${key}' is a cycle of symlinks: ${chain.join(' → ')}.`,
  },
  sourceCycle: {
    code: 6018,
    message: (key: string, chain: readonly string[]) =>
      `'${key}' links back to a package already on its chain: ${chain.join(' → ')}.`,
  },
  duplicateLinkKey: {
    code: 6019,
    message: (key: string) => `'${key}' is linked twice: a trailing '/' leaves a key the same.`,
  },
  missingProgramEntry: {
    code: 6020,
    message: (entry: string) => `No module of this package is named '${entry}'.`,
  },
  invalidFolder: {
    code: 6021,
    message: (dir: string) =>
      `'${dir}' is no folder here: write it relative, with '/', inside the repository for Git.`,
  },
  invalidCommit: {
    code: 6022,
    message: (commit: string) => `'${commit}' is no full commit name: a pin names 40 hex digits.`,
  },
  invalidHash: {
    code: 6023,
    message: (hash: string) => `'${hash}' is no content hash: a pin names 64 hex digits.`,
  },
  pathOutsideRepository: {
    code: 6024,
    message: (key: string) =>
      `'${key}' names a folder outside its package's repository: a Path link stays inside it.`,
  },
  staleLock: {
    code: 6025,
    message: (copies: readonly string[]) =>
      `package-lock.ista and vendor/ don't match the manifests (${copies.join(', ')}): run \`ista vendor\`.`,
  },
  missingHost: {
    code: 6027,
    message: (path: string) =>
      `No file is at '${path}': name a host by its path as an import does, with its extension.`,
  },
  unlinkedHost: {
    code: 6028,
    message: (path: string) => `'${path}' lies in no package this manifest links.`,
  },
  gitHost: {
    code: 6029,
    message: (path: string) =>
      `'${path}' lies in a package linked from Git, whose JavaScript is never vendored nor run: write a host in this package, or link that one by \`Source.Path\`.`,
  },
  nestedHost: {
    code: 6031,
    message: (path: string) =>
      `'${path}' belongs to a package of its own, whose folder holds a package.ista: link it by \`Source.Path\` and name the file under its mount.`,
  },
  repeatedExtern: {
    code: 6030,
    message: (path: string, other: string, extern: string) =>
      `'${path}' implements ${extern}, which '${other}' does too.`,
  },
  dependencyLinkProblem: {
    code: 6026,
    message: (copy: string, problem: string) => `The manifest of ${copy}: ${problem}`,
  },
});

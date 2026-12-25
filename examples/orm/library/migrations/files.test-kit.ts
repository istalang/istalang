/**
 * The externs of files.ista over a package kept in memory, for the tests of `migrate`: what it writes is laid out as
 * host/files.ts lays it out, by the toolchain's formatter.
 */

import { formatText } from '../../../../src/formatter/format.ts';
import { unreachable } from '../../../../src/foundation/structures/unreachable.ts';

/** What the program is given, each a function of a package held here. */
interface PackageOf {
  /** Each file of the package by its path, to which what is written is added. */
  readonly files?: Map<string, string>;
  /** Hears each line it prints. */
  readonly print?: ((line: string) => void) | undefined;
}

/** The externs of files.ista over `files`. */
export const filesExterns = ({ files = new Map(), print = () => undefined }: PackageOf) => ({
  '/pkg/migrations/files.filesIn(String)': (folder: string) =>
    [...files.keys()].flatMap((path) =>
      path.startsWith(`${folder}/`) ? [path.slice(folder.length + 1)] : [],
    ),
  '/pkg/migrations/files.writeModule(String, String)': (path: string, text: string) => {
    files.set(path, formatText(text) ?? unreachable(`${path} doesn't parse:\n${text}`));
    return null;
  },
  '/pkg/migrations/files.print(String)': (line: string) => {
    print(line);
    return null;
  },
});

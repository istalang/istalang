/**
 * Where a file a person attaches goes (kit-design.md §1): a store the page provides, which takes the
 * file and gives the string its field binds, and reads a stored string back as the file's name and
 * size, so an attached file shows after a reload. The view's ista only ever holds the string.
 *
 * - The one store today is a fake: the string encodes the file's size and name beside a random id,
 *   and nothing is kept. A real store (an upload endpoint) replaces `fakeFiles` through `Files`.
 */

import { createContext } from 'react';

/** A stored file as a person sees it. */
interface StoredFile {
  readonly name: string;
  readonly size: number;
}

export interface FileStore {
  /** Settles once `file` is stored, with what the field binds for it. */
  readonly upload: (file: File) => Promise<string>;
  readonly describe: (stored: string) => StoredFile;
}

const FAKE_PREFIX = 'fake-file';
const ID_RADIX = 36;

/** Encodes what a person sees of the file in the string itself; stores nothing. */
export const fakeFiles: FileStore = {
  upload: (file) =>
    Promise.resolve(
      [
        FAKE_PREFIX,
        Math.random().toString(ID_RADIX).slice(2),
        String(file.size),
        encodeURIComponent(file.name),
      ].join(':'),
    ),
  describe: (stored) => {
    const [prefix, , size, name] = stored.split(':');
    return prefix === FAKE_PREFIX && size !== undefined && name !== undefined
      ? { name: decodeURIComponent(name), size: Number(size) }
      : { name: stored, size: 0 };
  },
};

/** The page's file store. */
export const Files = createContext<FileStore>(fakeFiles);

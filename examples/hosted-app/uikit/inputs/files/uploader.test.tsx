/**
 * @vitest-environment happy-dom
 *
 * A file upload as a person meets it: a file picked is uploaded through the page's store and the
 * field binds what the store gives; a file of another type or over the size limit isn't taken, and
 * says so; an attached file shows its name and size, and is removed by its row. The store is the
 * kit's fake (inputs/files/files.ts), read back as the file it encodes.
 */

import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { drawn, frame } from '../../drawing.test-kit.tsx';
import { fakeFiles } from './files.ts';
import { sizeOf } from './uploader.tsx';

afterEach(cleanup);

const KILOBYTE = 1024;
const OVER_A_KILOBYTE = 2048;
const MEGABYTES = 3;
const THREE_MEGABYTES = MEGABYTES * KILOBYTE * KILOBYTE;
const NOT_TAKEN = /Not taken: b\.png \(not an allowed type\), c\.pdf \(over 1\.0 KB\)/u;

const upload = {
  accept: ['pdf'],
  maxSize: 1024n,
  variant: { _type: 'Dropzone' as const },
};

const single = (value: string | null): Node => ({
  _type: 'FileUpload',
  ...frame,
  label: 'Receipt',
  value,
  ...upload,
});

const several = (value: string[]): Node => ({
  _type: 'MultiFileUpload',
  ...frame,
  label: 'Receipts',
  value,
  ...upload,
});

const fileOf = (name: string, bytes: number) =>
  new File(['x'.repeat(bytes)], name, {
    type: name.endsWith('.pdf') ? 'application/pdf' : 'image/png',
  });

/** Picks `files` through the browse button's file input, as the browser hands them on. */
async function pick(...files: File[]) {
  const input = document.querySelector('input[type=file]') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  await act(async () => {
    fireEvent.change(input);
    await Promise.resolve();
  });
}

describe('a file upload', () => {
  it('binds what the store gives for a file picked, never the file', async () => {
    const { edit } = drawn(single(null));
    await pick(fileOf('a.pdf', 10));
    const [[path, stored]] = edit.mock.calls as [[string, string]];
    expect(path).toBe('/value');
    expect(fakeFiles.describe(stored)).toEqual({ name: 'a.pdf', size: 10 });
  });

  it('reads an extension written with its dot as without it', async () => {
    const { edit } = drawn({
      ...(single(null) as Extract<Node, { _type: 'FileUpload' }>),
      accept: ['.pdf'],
    });
    await pick(fileOf('a.pdf', 10));
    expect(edit).toHaveBeenCalledOnce();
  });

  it('takes no file of another type or over its size, and names them with why', async () => {
    const { edit } = drawn(single(null));
    await pick(fileOf('b.png', 10), fileOf('c.pdf', OVER_A_KILOBYTE));
    expect(edit).not.toHaveBeenCalled();
    expect(screen.getByText(NOT_TAKEN)).toBeTruthy();
  });

  it('shows an attached file by its name and size, and removes it by its row', async () => {
    const stored = await fakeFiles.upload(fileOf('d.pdf', KILOBYTE));
    const { edit } = drawn(several([stored]));
    expect(screen.getByText('d.pdf')).toBeTruthy();
    expect(screen.getByText('1.0 KB')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove d.pdf' }));
    expect(edit.mock.calls).toEqual([['/value', []]]);
  });

  it('adds what is picked to what a multi-file upload holds', async () => {
    const kept = await fakeFiles.upload(fileOf('e.pdf', 1));
    const { edit } = drawn(several([kept]));
    await pick(fileOf('f.pdf', 1));
    const [[, attached]] = edit.mock.calls as [[string, string[]]];
    expect(attached.map((each) => fakeFiles.describe(each).name)).toEqual(['e.pdf', 'f.pdf']);
  });
});

describe('two picks one after another', () => {
  it('both attach, the second added to what the first attached', async () => {
    const attached: string[] = [];
    const { edit } = drawn(several(attached));
    edit.mockImplementation((_, value) => {
      attached.splice(0, attached.length, ...(value as string[]));
      return Promise.resolve();
    });
    await pick(fileOf('g.pdf', 1));
    await pick(fileOf('h.pdf', 1));
    expect(attached.map((each) => fakeFiles.describe(each).name)).toEqual(['g.pdf', 'h.pdf']);
  });
});

describe('a size', () => {
  it('reads in the largest unit it reaches', () => {
    expect([sizeOf(0), sizeOf(KILOBYTE), sizeOf(THREE_MEGABYTES)]).toEqual([
      '0 B',
      '1.0 KB',
      '3.0 MB',
    ]);
  });
});

/**
 * What FileUpload and MultiFileUpload draw (file-upload.schema.ts), one uploader for both: a zone
 * to drop files on or browse from (or, as `Button`, one button), each file uploading as it is
 * picked, then a row with its name and size to remove it by.
 *
 * - **A file is uploaded at once** through the page's file store
 *   (inputs/files/file-upload/files.ts), and what the store gives for it is handed on (`attach`);
 *   the field never binds a file.
 * - **Files not taken** (another type than `accept`, over `maxSize`) aren't uploaded, as a number
 *   input never hands on a number past its bounds; their names show under the zone until the next
 *   pick, so the person knows why.
 */

import { File as FileIcon, LoaderCircle, Paperclip, Upload, X } from 'lucide-react';
import { type ReactNode, useContext, useId, useState } from 'react';
import { Button, DropZone, FileTrigger } from 'react-aria-components';
import type { z } from 'zod';
import { buttonClass, iconButtonClass } from '../../../actions/button/button.tsx';
import { toneColours } from '../../../values/tone/tone.ts';
import { describedBy, Field, type FieldFrame, fixed } from '../../field/field.tsx';
import type { uploadProps } from './file-upload.schema.ts';
import { Files } from './files.ts';

type Uploading = { readonly [K in keyof typeof uploadProps]: z.output<(typeof uploadProps)[K]> };

const BROWSE = 'Browse';
const ATTACH = 'Attach file';
const NO_FILE = 'No file yet';
const DROP_HERE = 'Drop files here, or';
const NOT_TAKEN = 'Not taken:';

const KIBI = 1024;
const MEBI = KIBI * KIBI;
const GIBI = MEBI * KIBI;

/** Each unit a size is written in, the largest first, with its bytes. */
const UNITS = [
  ['GB', GIBI],
  ['MB', MEBI],
  ['KB', KIBI],
  ['B', 1],
] as const;

const SIZE_TEXT = /^\s*(?<amount>\d+(?:\.\d+)?)\s*(?<unit>[KMG]?B)\s*$/iu;

/** `10 MB` as bytes; text that is no size reads as no limit. */
const bytesOf = (size: string | null) => {
  const { amount, unit } = SIZE_TEXT.exec(size ?? '')?.groups ?? {};
  const bytes = UNITS.find(([name]) => name === unit?.toUpperCase())?.[1];
  return amount === undefined || bytes === undefined
    ? Number.POSITIVE_INFINITY
    : Number(amount) * bytes;
};

/** `bytes` as a person reads a size: the largest unit it reaches, one decimal. */
export const sizeOf = (bytes: number) => {
  const [unit, each] = UNITS.find(([, of]) => bytes >= of) ?? ['B', 1];
  return each === 1 ? `${bytes} ${unit}` : `${(bytes / each).toFixed(1)} ${unit}`;
};

/** Whether `file` is of a type `accept` names: an extension (`pdf`) or a kind (`image`). */
const accepted = (accept: readonly string[], file: File) =>
  accept.length === 0 ||
  accept.some(
    (each) =>
      file.name.toLowerCase().endsWith(`.${each.toLowerCase()}`) ||
      file.type.startsWith(`${each.toLowerCase()}/`),
  );

export interface UploaderProps {
  readonly frame: FieldFrame;
  readonly upload: Uploading;
  readonly multiple: boolean;
  readonly attached: readonly string[];
  /** Hands on what is attached now, every stored string. */
  readonly attach: (stored: string[]) => void;
}

const rowClass = 'flex items-center gap-2.5 rounded-lg border border-hairline px-3 py-2 text-row';

/** Files being uploaded, then those attached, a row each, removable unless the field is fixed. */
function Rows({
  uploading,
  attached,
  remove,
}: {
  readonly uploading: readonly string[];
  readonly attached: readonly string[];
  readonly remove: ((stored: string) => void) | null;
}) {
  const files = useContext(Files);
  return (
    <ul className="flex flex-col gap-1.5">
      {uploading.map((name) => (
        <li className={rowClass} key={`uploading ${name}`}>
          <LoaderCircle
            aria-hidden="true"
            className="size-4 animate-spin text-ink-3 motion-reduce:animate-none"
          />
          <span className="flex-1 truncate">{name}</span>
        </li>
      ))}
      {attached.map((stored) => {
        const { name, size } = files.describe(stored);
        return (
          <li className={rowClass} key={stored}>
            <FileIcon aria-hidden="true" className="size-4 text-ink-3" />
            <span className="flex-1 truncate text-ink-1">{name}</span>
            <span className="text-badge text-ink-3">{sizeOf(size)}</span>
            {remove === null ? null : (
              <Button
                aria-label={`Remove ${name}`}
                className={iconButtonClass('Ghost', 'Sm')}
                onPress={() => remove(stored)}
              >
                <X aria-hidden="true" className="size-[1.1em]" />
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The zone files are dropped on, holding the browse button and what it takes. */
function Zone({
  upload,
  disabled,
  take,
  browse,
}: {
  readonly upload: Uploading;
  readonly disabled: boolean;
  readonly take: (files: readonly File[]) => void;
  readonly browse: ReactNode;
}) {
  const limits = [upload.accept.join(', '), upload.maxSize ?? ''].filter(Boolean).join(' · ');
  return (
    <DropZone
      className="flex flex-col items-center gap-2 rounded-xl border border-hairline-strong border-dashed px-4 py-6 text-center text-ink-2 text-row data-drop-target:border-outline-variant data-drop-target:bg-surface-container-low"
      isDisabled={disabled}
      onDrop={async ({ items }) =>
        take(
          await Promise.all(
            items.flatMap((item) => (item.kind === 'file' ? [item.getFile()] : [])),
          ),
        )
      }
    >
      <Upload aria-hidden="true" className="size-5 text-ink-3" />
      <span>{DROP_HERE}</span>
      {browse}
      {limits === '' ? null : <span className="text-badge text-ink-3">{limits}</span>}
    </DropZone>
  );
}

export function Uploader({ frame, upload, multiple, attached, attach }: UploaderProps) {
  const files = useContext(Files);
  const id = useId();
  const [uploading, setUploading] = useState<readonly string[]>([]);
  const [refused, setRefused] = useState<readonly string[]>([]);
  const take = async (picked: readonly File[]) => {
    const limit = bytesOf(upload.maxSize);
    const taken = picked.filter((file) => accepted(upload.accept, file) && file.size <= limit);
    setRefused(picked.filter((file) => !taken.includes(file)).map(({ name }) => name));
    const chosen = multiple ? taken : taken.slice(0, 1);
    setUploading(chosen.map(({ name }) => name));
    const stored = await Promise.all(chosen.map(files.upload));
    setUploading([]);
    if (stored.length > 0) {
      attach(multiple ? [...attached, ...stored] : stored);
    }
  };
  const off = fixed(frame);
  const asButton = upload.variant._type === 'Button';
  const browse = (
    <FileTrigger
      acceptedFileTypes={upload.accept.map((each) => (each.includes('/') ? each : `.${each}`))}
      allowsMultiple={multiple}
      onSelect={(list) => take([...(list ?? [])])}
    >
      <Button
        {...describedBy(id, frame)}
        className={buttonClass(asButton ? 'Ghost' : 'Secondary', 'Sm')}
        isDisabled={off}
      >
        <Paperclip aria-hidden="true" className="size-[1.1em]" />
        {asButton ? ATTACH : BROWSE}
      </Button>
    </FileTrigger>
  );
  return (
    <Field frame={frame} id={id}>
      {asButton ? (
        <div className="flex items-center gap-3">
          {browse}
          {attached.length === 0 && uploading.length === 0 ? (
            <span className="text-ink-3 text-row">{NO_FILE}</span>
          ) : null}
        </div>
      ) : (
        <Zone browse={browse} disabled={off} take={take} upload={upload} />
      )}
      {refused.length === 0 ? null : (
        <span className={`text-badge ${toneColours.Danger.text}`}>
          {`${NOT_TAKEN} ${refused.join(', ')}`}
        </span>
      )}
      <Rows
        attached={attached}
        remove={off ? null : (stored) => attach(attached.filter((each) => each !== stored))}
        uploading={uploading}
      />
    </Field>
  );
}

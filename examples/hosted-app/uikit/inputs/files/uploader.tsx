/**
 * What FileUpload and MultiFileUpload draw (upload-props.ts), one uploader for both: a zone to drop
 * files on or browse from (or, as `Button`, one button), each file uploading as it is picked, then a
 * row with its name and size to remove it by.
 *
 * - **A file is uploaded at once** through the page's file store (files.ts), and what the store
 *   gives for it is attached: the field never binds a file. Picks are taken one after another, each
 *   adding to what is attached once the last pick's edit settled, so two picks lose nothing.
 * - **Files not taken** (another type than `accept`, over `maxSize`) aren't uploaded, as a number
 *   input never hands on a number past its bounds; their names show under the zone until the next
 *   pick, so the person knows why.
 * - **`accept`** is read once into the browser's accept types, which both the file picker and what
 *   is dropped are held to.
 */

import { File as FileIcon, LoaderCircle, Paperclip, Upload, X } from 'lucide-react';
import { type ReactNode, useContext, useId, useRef, useState } from 'react';
import { Button, DropZone, FileTrigger } from 'react-aria-components';
import { buttonClass, iconButtonClass } from '../../actions/button/button.tsx';
import type { DrawnProps, Edited } from '../../kit/ui.ts';
import { toneColours } from '../../values/tone/tone.ts';
import { describedBy, Field, type FieldFrame, fixed } from '../field/field.tsx';
import { Files } from './files.ts';
import type { uploadProps } from './upload-props.ts';

const BROWSE = 'Browse';
const ATTACH = 'Attach file';
const NO_FILE = 'No file yet';
const DROP_HERE = 'Drop files here, or';
const NOT_TAKEN = 'Not taken:';

/** The kinds `accept` may name whole (`image`: any image). */
const KINDS = new Set(['image', 'audio', 'video', 'text', 'font']);

const KIBI = 1024;

/** Each unit a size is written in, the largest first, with its bytes. */
const UNITS = [
  ['GB', KIBI * KIBI * KIBI],
  ['MB', KIBI * KIBI],
  ['KB', KIBI],
] as const;

/** `bytes` as a person reads a size: the largest unit it reaches, one decimal. */
export const sizeOf = (bytes: number) => {
  const unit = UNITS.find(([, each]) => bytes >= each);
  return unit === undefined ? `${bytes} B` : `${(bytes / unit[1]).toFixed(1)} ${unit[0]}`;
};

/** An `accept` entry as the browser's accept type: a MIME type as is, a kind as `kind/*`, an
 * extension as `.ext`. */
const acceptTypeOf = (entry: string) => {
  const lower = entry.toLowerCase();
  if (lower.includes('/')) {
    return lower;
  }
  return KINDS.has(lower) ? `${lower}/*` : `.${lower}`;
};

/** Whether `file` is of one of `types` (acceptTypeOf's): its extension, its MIME type or kind. */
const accepted = (types: readonly string[], file: File) =>
  types.length === 0 ||
  types.some((type) => {
    if (type.startsWith('.')) {
      return file.name.toLowerCase().endsWith(type);
    }
    return type.endsWith('/*') ? file.type.startsWith(type.slice(0, -1)) : file.type === type;
  });

export interface UploaderProps {
  readonly frame: FieldFrame;
  readonly upload: DrawnProps<typeof uploadProps>;
  readonly multiple: boolean;
  /** What is attached, every stored string; one at most unless `multiple`. */
  readonly attached: Edited<string[]>;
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
  limits,
  disabled,
  take,
  browse,
}: {
  readonly limits: string;
  readonly disabled: boolean;
  readonly take: (files: readonly File[]) => void;
  readonly browse: ReactNode;
}) {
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

/**
 * Taking picked files: upload those `types` and `maxSize` allow, then attach what the store gave,
 * one pick after another, each reading what is attached once the one before it settled.
 */
function useTake({ upload, multiple, attached }: Omit<UploaderProps, 'frame'>, types: string[]) {
  const files = useContext(Files);
  const [uploading, setUploading] = useState<readonly string[]>([]);
  const [refused, setRefused] = useState<readonly string[]>([]);
  const latest = useRef(attached);
  latest.current = attached;
  const queue = useRef(Promise.resolve());
  const limit = upload.maxSize === null ? Number.POSITIVE_INFINITY : Number(upload.maxSize);
  const takeNow = async (picked: readonly File[]) => {
    const taken = picked.filter((file) => accepted(types, file) && file.size <= limit);
    setRefused(picked.filter((file) => !taken.includes(file)).map(({ name }) => name));
    const chosen = multiple ? taken : taken.slice(0, 1);
    setUploading(chosen.map(({ name }) => name));
    const stored = await Promise.all(chosen.map(files.upload));
    setUploading([]);
    if (stored.length > 0) {
      const { value, edit } = latest.current;
      await edit(multiple ? [...value, ...stored] : stored);
    }
  };
  const take = (picked: readonly File[]) => {
    queue.current = queue.current.then(() => takeNow(picked));
  };
  return { uploading, refused, take };
}

export function Uploader({ frame, upload, multiple, attached }: UploaderProps) {
  const id = useId();
  const types = upload.accept.map(acceptTypeOf);
  const { uploading, refused, take } = useTake({ upload, multiple, attached }, types);
  const off = fixed(frame);
  const asButton = upload.variant._type === 'Button';
  const browse = (
    <FileTrigger
      acceptedFileTypes={types}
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
  const limits = [
    upload.accept.join(', '),
    upload.maxSize === null ? '' : sizeOf(Number(upload.maxSize)),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Field frame={frame} id={id}>
      {asButton ? (
        <div className="flex items-center gap-3">
          {browse}
          {attached.value.length === 0 && uploading.length === 0 ? (
            <span className="text-ink-3 text-row">{NO_FILE}</span>
          ) : null}
        </div>
      ) : (
        <Zone browse={browse} disabled={off} limits={limits} take={take} />
      )}
      {refused.length === 0 ? null : (
        <span className={`text-badge ${toneColours.Danger.text}`}>
          {`${NOT_TAKEN} ${refused.join(', ')}`}
        </span>
      )}
      <Rows
        attached={attached.value}
        remove={
          off ? null : (stored) => attached.edit(attached.value.filter((each) => each !== stored))
        }
        uploading={uploading}
      />
    </Field>
  );
}

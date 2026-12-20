/**
 * An option as every place drawing one draws it (a picker's item, a radio or checkbox row, a
 * segment, a tab, a step): its icon, its label with its count after it, and its description under
 * it. Where it sits gives
 * its label's look (a step's state, a tab's selection) and whether its description shows (a segment
 * and a tab are one line).
 */

import type { ReactNode } from 'react';
import type { z } from 'zod';
import { Icon } from '../icon/icon.tsx';
import type { option } from './option.schema.ts';

export type Option = z.output<typeof option>;

/** What an option shows, apart from the value it stands for (a lone checkbox's label shows too): its
 * label as drawn, which a picker marks what was typed in. */
export type OptionText = Pick<Option, 'icon' | 'description' | 'count'> & {
  readonly label: ReactNode;
};

export function OptionLabel({
  option: { icon, label, description, count },
  labelClass = '',
  described = true,
}: {
  readonly option: OptionText;
  readonly labelClass?: string;
  readonly described?: boolean;
}) {
  return (
    <>
      {icon === null ? null : <Icon className="size-[1.1em] shrink-0" name={icon._type} />}
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="flex items-center gap-1.5">
          <span className={labelClass}>{label}</span>
          {count === null ? null : (
            <span className="rounded-full bg-surface-container px-1.75 font-semibold text-badge text-ink-2 tabular-nums">
              {String(count)}
            </span>
          )}
        </span>
        {!described || description === null ? null : (
          <span className="text-control text-ink-2 leading-[1.45]">{description}</span>
        )}
      </span>
    </>
  );
}

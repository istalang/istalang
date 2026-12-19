/**
 * An option as every place drawing one draws it (a picker's item, a radio or checkbox row, a
 * segment, a tab, a step): its icon, its label, and its description under it. Where it sits gives
 * its label's look (a step's state, a tab's selection) and whether its description shows (a segment
 * and a tab are one line).
 */

import type { z } from 'zod';
import { Icon } from '../icon/icon.tsx';
import type { option } from './option.schema.ts';

export type Option = z.output<typeof option>;

/** What an option shows, apart from the value it stands for (a lone checkbox's label shows too). */
export type OptionText = Pick<Option, 'icon' | 'label' | 'description'>;

export function OptionLabel({
  option: { icon, label, description },
  labelClass = '',
  described = true,
}: {
  readonly option: OptionText;
  readonly labelClass?: string;
  readonly described?: boolean;
}) {
  return (
    <>
      {icon === null ? null : <Icon name={icon._type} />}
      <span className="flex flex-1 flex-col">
        <span className={labelClass}>{label}</span>
        {!described || description === null ? null : (
          <span className="text-ink-3 text-sm">{description}</span>
        )}
      </span>
    </>
  );
}

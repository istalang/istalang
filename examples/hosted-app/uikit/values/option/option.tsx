/** An option as every picker draws it: its icon, its label, and its description under it. */

import type { z } from 'zod';
import { Icon } from '../icon/icon.tsx';
import type { option } from './option.schema.ts';

export type Option = z.output<typeof option>;

export function OptionLabel({ option: { icon, label, description } }: { readonly option: Option }) {
  return (
    <>
      {icon === null ? null : <Icon name={icon._type} />}
      <span className="flex flex-1 flex-col">
        <span>{label}</span>
        {description === null ? null : <span className="text-ink-3 text-sm">{description}</span>}
      </span>
    </>
  );
}

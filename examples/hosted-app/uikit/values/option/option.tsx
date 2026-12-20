/**
 * An option as every place drawing one draws it (a picker's item, a radio or checkbox row, a
 * segment, a tab, a step): its icon, its label with its count after it, and its description under
 * it. Where it sits gives
 * its label's look (a step's state, a tab's selection) and whether its description shows (a segment
 * and a tab are one line).
 *
 * - **A choice's value is any JSON** (an enum's variant is an object), so what keys it, a react-aria
 *   collection's key and an input's `value`, is its JSON's text (`choiceKey`), which ista writes
 *   canonically: equal values, one key. It is URI-encoded, since react-aria finds an item by its key
 *   in a CSS selector, where a JSON string's quotes would need escapes every DOM must read alike. A
 *   pick goes back as the option's own value, never the key.
 */

import { encodeJson } from 'istalang/json';
import type { ReactNode } from 'react';
import type { Key } from 'react-aria-components';
import type { z } from 'zod';
import type { ChoiceValue } from '../../kit/ista-types.ts';
import { Icon } from '../icon/icon.tsx';
import type { option } from './option.schema.ts';

export type Option = z.output<typeof option>;

/** A choice's value as the key a collection or an input takes. */
export const choiceKey = (value: ChoiceValue): string => encodeURIComponent(encodeJson(value));

/** The value of the option among `options` whose key is `key`: what a person picked. */
export const valueOfKey = (
  options: readonly { readonly value: ChoiceValue }[],
  key: Key,
): ChoiceValue | undefined => options.find(({ value }) => choiceKey(value) === String(key))?.value;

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

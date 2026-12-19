/**
 * An avatar's view: the person's initials on a neutral fill, from the name the platform's profiles
 * give them (profiles.ts), with that name beside it when `showName`.
 */

import { useContext } from 'react';
import type { z } from 'zod';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import type { size } from '../../values/size/size.schema.ts';
import { avatar } from './avatar.schema.ts';
import { Profiles } from './profiles.ts';

const sizes: Readonly<Record<z.output<typeof size>['_type'], string>> = {
  Sm: 'size-6 text-[0.625em]',
  Md: 'size-8 text-xs',
  Lg: 'size-11 text-sm',
};

const SPACES = /\s+/u;

/** `name`'s initials: its first two words' first letters. */
const initialsOf = (name: string) =>
  name
    .split(SPACES)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('');

function AvatarView({ person, size: sized, showName }: Drawn<typeof avatar>) {
  const name = useContext(Profiles)(person);
  return (
    <span className="inline-flex items-center gap-2" title={name}>
      <span
        aria-hidden={showName}
        className={`inline-flex items-center justify-center rounded-full bg-surface-container font-semibold text-ink-2 ${sizes[sized._type]}`}
      >
        {initialsOf(name)}
      </span>
      {showName ? <span>{name}</span> : null}
    </span>
  );
}

export const avatarUi = uiOf(avatar, {
  view: (props) => <AvatarView {...props} />,
  text: ({ person }) => person,
});

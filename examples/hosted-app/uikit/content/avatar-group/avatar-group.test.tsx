/**
 * @vitest-environment happy-dom
 *
 * An avatar group as drawn: its first `max` Avatars, then how many more as "+n"; none when all fit.
 */

import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { avatar, drawn } from '../../drawing.test-kit.tsx';

afterEach(cleanup);

const people = ['Ali Rad', 'Bita Sami', 'Cyrus Vafa', 'Dara Zand'];

/** A count drawn after the avatars shown. */
const MORE = /^\+/u;

const group = (max: bigint): Node => ({
  _type: 'AvatarGroup',
  max,
  avatars: people.map(avatar),
});

describe('an avatar group', () => {
  it('draws its first max avatars, then how many more', () => {
    drawn(group(2n));
    expect(screen.getByText('AR')).not.toBeNull();
    expect(screen.getByText('BS')).not.toBeNull();
    expect(screen.queryByText('CV')).toBeNull();
    expect(screen.getByText('+2')).not.toBeNull();
  });

  it('draws no count when every avatar fits', () => {
    drawn(group(BigInt(people.length)));
    expect(screen.getByText('DZ')).not.toBeNull();
    expect(screen.queryByText(MORE)).toBeNull();
  });
});

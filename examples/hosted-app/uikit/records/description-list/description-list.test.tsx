/**
 * @vitest-environment happy-dom
 *
 * A description list as drawn: each label with its value; a full-span pair takes the whole row; its
 * columns kept within the kit's 1–3, each class given only from the width that allows it; a
 * one-column list sets its labels beside their values from regular.
 */

import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { drawn } from '../../drawing.test-kit.tsx';

afterEach(cleanup);

const pair = (label: string, value: string, span: 'Cell' | 'Full' = 'Cell'): Node => ({
  _type: 'DescriptionItem',
  label,
  span: { _type: span },
  value: [
    {
      _type: 'Text',
      text: value,
      size: { _type: 'Md' },
      tone: { _type: 'Neutral' },
      muted: false,
      strong: false,
      lines: null,
      align: { _type: 'Start' },
    },
  ],
});

const descriptions = (columns: bigint, items: Node[]): Node => ({
  _type: 'DescriptionList',
  columns,
  items,
});

/** More columns than the kit allows. */
const TOO_MANY = 9n;

const gridOf = (container: HTMLElement) => container.querySelector('dl')?.className ?? '';

describe('a description list', () => {
  it('draws each label with its value, a full-span pair across the row', () => {
    drawn(descriptions(2n, [pair('Vendor', 'Acme'), pair('Reason', 'Team offsite', 'Full')]));
    expect(screen.getByText('Vendor').tagName).toBe('DT');
    expect(screen.getByText('Acme').closest('dd')).not.toBeNull();
    expect(screen.getByText('Reason').parentElement?.className).toContain('col-span-full');
  });

  it('keeps its columns within 1–3, the third only wide', () => {
    expect(gridOf(drawn(descriptions(TOO_MANY, [pair('a', 'b')])).container)).toContain(
      '@wide:grid-cols-3',
    );
    cleanup();
    expect(gridOf(drawn(descriptions(2n, [pair('a', 'b')])).container)).not.toContain('@wide:');
    cleanup();
    expect(gridOf(drawn(descriptions(0n, [pair('a', 'b')])).container)).not.toContain('@regular:');
  });

  it('sets labels beside values from regular only in one column', () => {
    drawn(descriptions(1n, [pair('Vendor', 'Acme')]));
    expect(screen.getByText('Vendor').parentElement?.className).toContain('@regular:grid');
    cleanup();
    drawn(descriptions(2n, [pair('Vendor', 'Acme')]));
    expect(screen.getByText('Vendor').parentElement?.className).not.toContain('@regular:grid');
  });
});

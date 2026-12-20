/**
 * @vitest-environment happy-dom
 *
 * A path: its crumbs in order, the last the current page and no link, a crumb pressed at its path.
 */

import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { drawn } from '../../drawing.test-kit.tsx';
import { textOf } from '../../drawing.tsx';

afterEach(cleanup);

const crumb = (label: string, press: boolean): Node => ({
  _type: 'Breadcrumb',
  label,
  press: press ? true : null,
});

const path: Node = {
  _type: 'Breadcrumbs',
  children: [crumb('Requests', true), crumb('PR-1042', false)],
};

describe('a path', () => {
  it('marks the current page, which is no link', () => {
    drawn(path);
    expect(document.querySelector('[aria-current="page"]')?.textContent).toContain('PR-1042');
    expect(textOf(path)).toBe('Requests | PR-1042');
  });

  it('presses a crumb at its path', () => {
    const { press } = drawn(path);
    fireEvent.click(screen.getAllByText('Requests')[0] as HTMLElement);
    expect(press.mock.calls).toEqual([['/children/0/press']]);
  });
});

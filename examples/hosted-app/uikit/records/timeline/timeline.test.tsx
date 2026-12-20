/**
 * @vitest-environment happy-dom
 *
 * A timeline as drawn: the view gives its events oldest first, and it draws them newest first unless
 * `order` says oldest; an event names its actor as the platform's profiles do, beside its time in
 * the person's locale; its dot takes its tone.
 */

import { cleanup, render, screen } from '@testing-library/react';
import { I18nProvider } from 'react-aria-components';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { Profiles } from '../../content/avatar/profiles.ts';
import { drawn } from '../../drawing.test-kit.tsx';
import { DrawingView } from '../../drawing.tsx';

afterEach(cleanup);

type NodeOf<T extends Node['_type']> = Extract<Node, { _type: T }>;

const event = (title: string, over: Partial<NodeOf<'TimelineItem'>> = {}): Node => ({
  _type: 'TimelineItem',
  title,
  time: '2026-05-12T10:20:00Z',
  description: null,
  actor: null,
  tone: { _type: 'Neutral' },
  icon: null,
  ...over,
});

const timeline = (order: 'Newest' | 'Oldest'): Node => ({
  _type: 'Timeline',
  order: { _type: order },
  items: [event('Submitted'), event('Approved')],
});

const titles = () =>
  screen
    .getAllByRole('listitem')
    .map((each) => each.querySelector('span + div span span')?.textContent);

describe('a timeline', () => {
  it('draws its events newest first, or oldest first as given', () => {
    drawn(timeline('Newest'));
    expect(titles()).toEqual(['Approved', 'Submitted']);
    cleanup();
    drawn(timeline('Oldest'));
    expect(titles()).toEqual(['Submitted', 'Approved']);
  });

  it("names an event's actor by the platform's profiles, its time at the end of its title", () => {
    const drawing = {
      _type: 'Timeline',
      order: { _type: 'Oldest' },
      items: [event('Approved', { actor: 'p-7' })],
    } as const satisfies Node;
    render(
      <I18nProvider locale="en-US">
        <Profiles.Provider value={() => 'Sara Ahmadi'}>
          <DrawingView
            actions={{ edit: () => Promise.resolve(), press: () => undefined }}
            drawing={drawing}
          />
        </Profiles.Provider>
      </I18nProvider>,
    );
    const when = new Intl.DateTimeFormat('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date('2026-05-12T10:20:00Z'));
    expect(
      [screen.getByText('Sara Ahmadi'), screen.getByText(when)].map((each) => each.tagName),
    ).toEqual(['SPAN', 'TIME']);
  });

  it('tints its dot by its tone', () => {
    const { container } = drawn({
      _type: 'Timeline',
      order: { _type: 'Oldest' },
      items: [event('Rejected', { tone: { _type: 'Danger' } })],
    });
    expect(container.querySelector('li > span')?.className).toContain('--danger-bg');
  });
});

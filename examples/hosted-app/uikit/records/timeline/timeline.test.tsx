/**
 * @vitest-environment happy-dom
 *
 * A timeline as drawn: the view gives its events oldest first, and it draws them newest first unless
 * `order` says oldest; an event names its actor as the platform's profiles do, beside its time; its
 * dot takes its tone.
 */

import { cleanup, render, screen } from '@testing-library/react';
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
  time: '12 May, 10:20',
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
  screen.getAllByRole('listitem').map((each) => each.querySelector('span + div span')?.textContent);

describe('a timeline', () => {
  it('draws its events newest first, or oldest first as given', () => {
    drawn(timeline('Newest'));
    expect(titles()).toEqual(['Approved', 'Submitted']);
    cleanup();
    drawn(timeline('Oldest'));
    expect(titles()).toEqual(['Submitted', 'Approved']);
  });

  it("names an event's actor by the platform's profiles, beside its time", () => {
    const drawing = {
      _type: 'Timeline',
      order: { _type: 'Oldest' },
      items: [event('Approved', { actor: 'p-7' })],
    } as const satisfies Node;
    render(
      <Profiles.Provider value={() => 'Sara Ahmadi'}>
        <DrawingView
          actions={{ edit: () => Promise.resolve(), press: () => undefined }}
          drawing={drawing}
        />
      </Profiles.Provider>,
    );
    expect(screen.getByText('Sara Ahmadi · 12 May, 10:20')).not.toBeNull();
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

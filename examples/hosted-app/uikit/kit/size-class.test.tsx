/**
 * @vitest-environment happy-dom
 *
 * Which boxes set a size class (size-class.ts): a Card and a Section, whatever they hold, so what
 * sits in them reads their width. (The dialog frame's body is tested beside it; whether a width
 * really switches a class is the browser's, which happy-dom doesn't lay out.)
 */

import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../components.ts';
import { card, drawn } from '../drawing.test-kit.tsx';
import { SIZE_CLASS } from './size-class.ts';

afterEach(cleanup);

const section: Node = {
  _type: 'Section',
  title: 'History',
  description: null,
  actions: [],
  collapsible: false,
  defaultOpen: true,
  children: [],
};

describe('a size class', () => {
  it.each([
    ['a card', card(), 'section'],
    ['a section', section, 'section'],
  ])('is set by %s', (_, node, tag) => {
    const { container } = drawn(node);
    expect(container.querySelector(tag)?.classList.contains(SIZE_CLASS)).toBe(true);
  });
});

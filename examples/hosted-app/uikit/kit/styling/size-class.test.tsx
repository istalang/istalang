/**
 * @vitest-environment happy-dom
 *
 * Which boxes set a size class (size-class.ts): a Card and a Section, whatever they hold, so what
 * sits in them reads their width; and that what reads a width (an `@regular:` class) sits *below* a
 * box that sets one, since a container query never reads the box it is set on, only an ancestor
 * (whether a width really switches a class is the browser's, which happy-dom doesn't lay out).
 */

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { buttonChild, card, drawn } from '../../drawing.test-kit.tsx';
import { DialogFrame } from '../../overlays/dialog-frame.tsx';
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

const READS_WIDTH = /(?:^|:)@(?:regular|wide|max-)/u;
const BODY = 'Body';

/** Whether `element` writes a class that reads a container's width: `@regular:`, `@wide:`, `@max-…`. */
const readsWidth = (element: Element) =>
  [...element.classList].some((each) => READS_WIDTH.test(each));

describe('what reads a size class', () => {
  it('sits below a box that sets one, in a dialog (which sits on no page box)', () => {
    render(
      <DialogFrame
        actions={[buttonChild('Cancel'), buttonChild('Save', true)]}
        description="Say why."
        onClose={() => undefined}
        open={true}
        size="Md"
        title="Reject the request?"
      >
        <p>{BODY}</p>
      </DialogFrame>,
    );
    const dialog = screen.getByRole('dialog');
    const readers = [...dialog.querySelectorAll('*')].filter(readsWidth);
    expect(readers.length).toBeGreaterThan(0);
    expect(
      readers.filter((each) => each.parentElement?.closest(`[class~="${SIZE_CLASS}"]`) === null),
    ).toEqual([]);
  });
});

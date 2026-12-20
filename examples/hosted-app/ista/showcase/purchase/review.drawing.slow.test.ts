/**
 * What the K7 screen (review.ista) draws, checked against the design kit's catalog (§3 of
 * research/kit-catalog.md): the components and their nesting, and that the drawing stays valid as
 * the request moves through every outcome its process allows.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../../test/timeouts.ts';
import { lastOutput } from '../../../platform/installation/opened.test-kit.ts';
import { isNode, type Node } from '../../../uikit/components.ts';
import { UIS } from '../../../uikit/drawing.tsx';
import { showcaseOpened, showcaseWorld, VIEW } from '../showcase.test-kit.ts';
import { DECIDE, OUTCOME } from './review.test-kit.ts';

/** A node as its kind and, in parentheses, its nested nodes by slot; equal siblings fold to `X*`. */
function outline(node: unknown): string {
  const slots: string[] = [];
  for (const [slot, value] of Object.entries(node as Record<string, unknown>)) {
    const nested = (Array.isArray(value) ? value : [value]).filter(
      (each): each is Node =>
        typeof each === 'object' && each !== null && (each as Node)._type in UIS,
    );
    if (nested.length > 0) {
      const names = nested.map(outline);
      const folded = names.every((name) => name === names[0]) && names.length > 1;
      const body = folded ? `${names[0]}*` : names.join(' ');
      slots.push(slot === 'children' ? body : `${slot}:${body}`);
    }
  }
  const kind = (node as Node)._type;
  return slots.length === 0 ? kind : `${kind}(${slots.join(' ')})`;
}

async function reviewing() {
  const page = await showcaseOpened(showcaseWorld(), 'review');
  const drawn = () => {
    const drawing = lastOutput(page.sara.screen, VIEW)?.drawing;
    if (drawing === undefined || !isNode(drawing, 'Page')) {
      throw new Error('the review page drew no Page');
    }
    return drawing;
  };
  const steps = () => {
    const [first] = drawn().children;
    if (first === undefined || !isNode(first, 'Steps')) {
      throw new Error('the page has no Steps first');
    }
    return first;
  };
  return { ...page, drawn, steps };
}

describe('the purchase review screen against the kit catalog', () => {
  it(
    'nests the catalog components as K7 does (AppShell is the platform frame, not drawn here)',
    async () => {
      const { open, drawn } = await reviewing();
      await open();
      const page = drawn();
      const kind = (node: Node | undefined) => node?._type;
      expect(page.children.map(kind)).toEqual([
        'Steps',
        'Alert',
        'Card',
        'Section',
        'Section',
        'Section',
      ]);
      expect(page.back.map(kind)).toEqual(['Link']);
      expect(page.status.map(kind)).toEqual(['Badge']);
      expect(page.actions.map(kind)).toEqual(['Button']);
      const [, alert, summary, items, decision, history] = page.children;
      expect(outline(alert)).toBe('Alert(Text)');
      expect(outline(summary)).toContain('Card(DescriptionList(items:');
      expect(outline(items)).toContain('Table(rows:TableRow(cells:Text*)*)');
      expect(outline(decision)).toBe(
        'Section(Card(Form(actions:Actions(Button*) RadioGroup MultiSelect TextArea)))',
      );
      expect(outline(history)).toBe('Section(Timeline(items:TimelineItem))');
    },
    longTestTimeout,
  );

  it(
    'keeps Steps on one of its steps once every stage approved',
    async () => {
      const { open, edit, press, steps, drawn } = await reviewing();
      await open();
      /** The approver's pick of "Approve", then the decide button. */
      const approve = async () => {
        await edit(OUTCOME, { _type: 'Approve' });
        await press(DECIDE);
      };
      // From "Team lead" through Finance and Purchasing to done, at the last stage.
      await approve();
      await approve();
      await approve();
      const { current, steps: all } = steps();
      expect(drawn().status[0]).toMatchObject({ _type: 'Badge' });
      expect(current).toEqual(all.at(-1)?.value);
      expect(current).toEqual({ _type: 'Purchasing' });
    },
    longTestTimeout,
  );

  it(
    'sends a request back to its first stage, marked Sent back',
    async () => {
      const { open, edit, press, steps } = await reviewing();
      await open();
      await edit(OUTCOME, { _type: 'SendBack' });
      const { text } = await press(DECIDE);
      expect(text).toContain('[Sent back]');
      expect(steps().current).toEqual({ _type: 'Requested' });
    },
    longTestTimeout,
  );
});

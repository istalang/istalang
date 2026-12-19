/**
 * The design kit's K7 screen (review.ista) on the host: the request drawn from its process, a
 * decision recorded there and drawn back, and a rejection that asks its reason in a modal first.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../../test/timeouts.ts';
import { isNode } from '../../../uikit/components.ts';
import { textOf } from '../../../uikit/drawing.tsx';
import { lastOutput, MODAL, opened, probeWorld, VIEW } from '../views-test-app.test-kit.ts';

/** The decision form, inside the "Your decision" section's card (review.ista `reviewView`). */
const FORM = '/children/4/children/0/children/0';
const OUTCOME = `${FORM}/children/0/value`;
const COMMENT = `${FORM}/children/2/value`;
const DECIDE = `${FORM}/actions/0/children/1/press`;
/** The reason modal's field and its button (reason.ista). */
const REASON = '/children/0/value';
const REJECT = '/actions/0/press';

/** The review page opened, with a way to edit a node of its view. */
async function reviewing() {
  const page = await opened(probeWorld(), 'review');
  const edit = (node: string, value: unknown, view?: string) =>
    page.send({ _type: 'Event', node, value }, view);
  return { ...page, edit };
}

describe('the purchase review screen', () => {
  it(
    'draws the request its process holds, over its budget',
    async () => {
      const { open } = await reviewing();
      const { text } = await open();
      expect(text).toContain('Laptops for design team');
      expect(text).toContain('[In review]');
      expect(text).toContain('The total is 1140 over');
      expect(text).toContain('MacBook Pro 14');
    },
    longTestTimeout,
  );

  it(
    'records an approval in the process and draws its history back',
    async () => {
      const { open, edit, press, sara } = await reviewing();
      /** The stage the Steps show, as the view drew it last. */
      const stage = () => {
        const drawn = lastOutput(sara.screen, VIEW)?.drawing;
        const steps = drawn !== undefined && isNode(drawn, 'Page') ? drawn.children[0] : undefined;
        return steps !== undefined && isNode(steps, 'Steps') ? steps.current : undefined;
      };
      await open();
      expect(stage()).toBe(1n);
      await edit(OUTCOME, 'Approve');
      await edit(COMMENT, 'Fine by me');
      const { text, told } = await press(DECIDE);
      expect(told).toBe('Approved; it moves to the next stage.');
      expect(text).toContain('Approved');
      expect(stage()).toBe(2n);
    },
    longTestTimeout,
  );

  it(
    'shows what the process refuses as the form error',
    async () => {
      const { open, press } = await reviewing();
      await open();
      expect((await press(DECIDE)).text).toContain('Choose a decision.');
    },
    longTestTimeout,
  );

  it(
    'asks a rejection its reason in a modal, refusing an empty one, then records it',
    async () => {
      const { open, edit, press, sara } = await reviewing();
      await open();
      expect((await edit(OUTCOME, 'Reject')).text).toContain('<Reject request>');
      await press(DECIDE);
      expect(lastOutput(sara.screen, VIEW)?.covered).toMatchObject({
        view: MODAL,
        title: 'Reject request',
      });
      await press(REJECT, MODAL);
      expect(textOf(lastOutput(sara.screen, MODAL)?.drawing)).toContain('Say why');
      await edit(REASON, 'Over budget', MODAL);
      const { text, told } = await press(REJECT, MODAL);
      expect(told).toBe('Rejected.');
      expect(text).toContain('[Rejected]');
      expect(text).toContain('Rejected: Over budget');
      expect(sara.executor.has(MODAL)).toBe(false);
    },
    longTestTimeout,
  );

  it(
    'decides nothing when the reason modal is closed',
    async () => {
      const { open, edit, press, send } = await reviewing();
      await open();
      await edit(OUTCOME, 'Reject');
      await press(DECIDE);
      const { text } = await send({ _type: 'Dismissed' }, MODAL);
      expect(text).toContain('[In review]');
      expect(text).not.toContain('Rejected:');
    },
    longTestTimeout,
  );
});

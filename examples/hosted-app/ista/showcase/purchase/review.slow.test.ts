/**
 * The design kit's K7 screen (review.ista) on the host: the request drawn from its process, a
 * decision recorded there and drawn back, and a rejection that asks its reason in a modal first.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../../test/timeouts.ts';
import { lastOutput } from '../../../platform/installation/opened.test-kit.ts';
import { isNode } from '../../../uikit/components.ts';
import { textOf } from '../../../uikit/drawing.tsx';
import { MODAL, showcaseOpened, showcaseWorld, VIEW } from '../showcase.test-kit.ts';
import { COMMENT, DECIDE, OUTCOME, REASON, REJECT } from './review.test-kit.ts';

/** The review page opened. */
const reviewing = () => showcaseOpened(showcaseWorld(), 'review');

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
      expect(stage()).toEqual({ _type: 'TeamLead' });
      await edit(OUTCOME, { _type: 'Approve' });
      await edit(COMMENT, 'Fine by me');
      const { text, told } = await press(DECIDE);
      expect(told).toBe('Approved; it moves to the next stage.');
      expect(text).toContain('Approved');
      expect(stage()).toEqual({ _type: 'Finance' });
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
      expect((await edit(OUTCOME, { _type: 'Reject' })).text).toContain('<Reject request>');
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
      await edit(OUTCOME, { _type: 'Reject' });
      await press(DECIDE);
      const { text } = await send({ _type: 'Dismissed' }, MODAL);
      expect(text).toContain('[In review]');
      expect(text).not.toContain('Rejected:');
    },
    longTestTimeout,
  );
});

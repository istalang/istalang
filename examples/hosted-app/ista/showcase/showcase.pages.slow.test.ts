/**
 * What a person does on the showcase's product screens, driven through the host: the Requests list's
 * filters, paging, archiving and the review it opens over it, the one record of requests every page
 * reads, the Onboarding wizard's refusals and steps, and the People search. The pages' drawings are
 * checked by showcase.drawing.slow.test.ts; their rules by the `*.test.ista` beside them.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { viewerOf } from '../../platform/installation/installation.ts';
import { lastOutput } from '../../platform/installation/opened.test-kit.ts';
import { textOf } from '../../uikit/drawing.tsx';
import { DECIDE, OUTCOME } from './purchase/review.test-kit.ts';
import {
  APP,
  MODAL,
  pathOf,
  placedNodeOf,
  showcaseOpened,
  showcaseWorld,
  VIEW,
} from './showcase.test-kit.ts';

/** The request ids a drawing's text shows, in order. */
const rowsIn = (text: string) => [...text.matchAll(/PR-\d+/gu)].map(([id]) => id);

/** The Requests page opened, with its view's last drawing. */
const listing = async () => {
  const page = await showcaseOpened(showcaseWorld(), 'requests');
  const drawn = () => lastOutput(page.sara.screen, VIEW)?.drawing;
  return { ...page, drawn };
};

describe('the Requests list', () => {
  it(
    'narrows its rows to a search, then to a status, and shows the empty state when none match',
    async () => {
      const { open, edit, press, drawn } = await listing();
      const all = await open();
      expect(rowsIn(all.text)).toHaveLength(5);
      expect(all.text).toContain('Laptops for design team');

      const searched = await edit(pathOf(drawn(), 'TextInput', 'Search', 'value'), 'chairs');
      expect(rowsIn(searched.text)).toEqual(['PR-2043']);

      const none = await edit(pathOf(drawn(), 'TextInput', 'Search', 'value'), 'zzz');
      expect(rowsIn(none.text)).toEqual([]);
      expect(none.text).toContain('No requests match');

      const cleared = await press(pathOf(drawn(), 'Button', 'Clear filters', 'press'));
      expect(rowsIn(cleared.text)).toHaveLength(5);

      const approved = await edit(pathOf(drawn(), 'SingleSelect', 'Status', 'value'), {
        _type: 'Approved',
      });
      expect(rowsIn(approved.text)).toEqual(['PR-2043', 'PR-2042']);
    },
    longTestTimeout,
  );

  it(
    'pages through every request, a page of five at a time',
    async () => {
      const { open, edit, drawn } = await listing();
      await open();
      const second = await edit(pathOf(drawn(), 'Table', undefined, 'page'), 2);
      expect(rowsIn(second.text)).toHaveLength(3);
    },
    longTestTimeout,
  );

  it(
    'shows the matches of a search made from the second page, not an empty page',
    async () => {
      const { open, edit, drawn } = await listing();
      await open();
      await edit(pathOf(drawn(), 'Table', undefined, 'page'), 2);
      const found = await edit(pathOf(drawn(), 'TextInput', 'Search', 'value'), 'chairs');
      expect(rowsIn(found.text)).toEqual(['PR-2043']);
    },
    longTestTimeout,
  );

  it(
    'opens a pressed row as its review in a modal, and lists the decision made there',
    async () => {
      const { open, edit, press, send, drawn, sara } = await listing();
      await open();
      await press(pathOf(drawn(), 'TableRow', 'PR-2044', 'press'));
      expect(lastOutput(sara.screen, VIEW)?.covered).toMatchObject({
        view: MODAL,
        title: 'Cloud credits',
      });
      const modal = () => lastOutput(sara.screen, MODAL)?.drawing;
      await send({ _type: 'Opened' }, MODAL);
      expect(textOf(modal())).toContain('Cloud credits');

      await edit(pathOf(modal(), 'RadioGroup', 'Decision', 'value'), { _type: 'Reject' }, MODAL);
      await press(pathOf(modal(), 'Button', 'Reject request', 'press'), MODAL);
      const reason = `${MODAL}/1`;
      await send({ _type: 'Opened' }, reason);
      const reasoning = () => lastOutput(sara.screen, reason)?.drawing;
      await edit(pathOf(reasoning(), 'TextArea', undefined, 'value'), 'Over budget', reason);
      await press(pathOf(reasoning(), 'Button', 'Reject request', 'press'), reason);
      await send({ _type: 'Dismissed' }, MODAL);
      const rejected = await edit(pathOf(drawn(), 'SingleSelect', 'Status', 'value'), {
        _type: 'Rejected',
      });
      expect(rowsIn(rejected.text)).toContain('PR-2044');
    },
    longTestTimeout,
  );
});

describe('the Requests list sort', () => {
  it(
    'orders its rows by the key a column names, whichever its place, and by the one chosen next',
    async () => {
      const { open, edit, drawn } = await listing();
      expect(rowsIn((await open()).text)[0]).toBe('PR-2041');
      const sortBy = async (by: string, descending: boolean) =>
        rowsIn(
          (
            await edit(pathOf(drawn(), 'Table', undefined, 'sort'), {
              by: { _type: by },
              descending,
            })
          ).text,
        );
      expect((await sortBy('Amount', false))[0]).toBe('PR-2046');
      expect(await sortBy('Id', true)).toEqual([
        'PR-2048',
        'PR-2047',
        'PR-2046',
        'PR-2045',
        'PR-2044',
      ]);
    },
    longTestTimeout,
  );
});

describe('the Onboarding wizard', () => {
  const onboarding = async () => {
    const page = await showcaseOpened(showcaseWorld(), 'onboarding');
    const drawn = () => lastOutput(page.sara.screen, VIEW)?.drawing;
    const next = () => page.press(pathOf(drawn(), 'Button', 'Next', 'press'));
    return { ...page, drawn, next };
  };

  it(
    'refuses a step that misses what it needs, then goes on, and keeps what was typed when going back',
    async () => {
      const { open, edit, press, drawn, next } = await onboarding();
      expect((await open()).text).toContain('Tell us about your team');

      const refused = await next();
      expect(refused.text).toContain('Give your team a name.');
      expect(refused.text).toContain('Tell us about your team');

      await edit(pathOf(drawn(), 'TextInput', 'Team name', 'value'), 'Design');
      expect((await next()).text).toContain('Invite people');
      expect((await press(pathOf(drawn(), 'Button', 'Back', 'press'))).text).toContain(
        'Tell us about your team',
      );
      expect(placedNodeOf(drawn(), 'TextInput', 'Team name')[1]).toMatchObject({ value: 'Design' });
    },
    longTestTimeout,
  );

  it(
    'finishes only once the terms are agreed, tells it, and starts over empty',
    async () => {
      const { open, edit, press, drawn, next, told } = await onboarding();
      await open();
      await edit(pathOf(drawn(), 'TextInput', 'Team name', 'value'), 'Design');
      await next();
      expect((await next()).text).toContain('Choose a plan');

      const refused = await press(pathOf(drawn(), 'Button', 'Finish', 'press'));
      expect(refused.text).toContain('Agree to the terms to finish.');
      expect(refused.text).not.toContain("You're all set");

      await edit(pathOf(drawn(), 'Checkbox', 'I agree to the terms', 'value'), true);
      const done = await press(pathOf(drawn(), 'Button', 'Finish', 'press'));
      expect(done.text).toContain("You're all set");
      expect(placedNodeOf(drawn(), 'EmptyState', "You're all set")[1]).toMatchObject({
        description: 'Design can start making requests.',
      });
      expect(done.told).toBe('Design is ready');
      expect(told()).toBe('Design is ready');

      const again = await press(pathOf(drawn(), 'Button', 'Start over', 'press'));
      expect(again.text).toContain('Tell us about your team');
      expect(placedNodeOf(drawn(), 'TextInput', 'Team name')[1]).toMatchObject({ value: '' });
    },
    longTestTimeout,
  );
});

describe('the People directory', () => {
  const people = async () => {
    const page = await showcaseOpened(showcaseWorld(), 'people');
    return { ...page, drawn: () => lastOutput(page.sara.screen, VIEW)?.drawing };
  };

  it(
    'narrows its cards to a search of name, role or team',
    async () => {
      const { open, edit, drawn } = await people();
      const all = await open();
      expect(all.text).toContain('Sara');
      expect(all.text).toContain('Ali');
      const found = await edit(pathOf(drawn(), 'TextInput', 'Search people', 'value'), 'engineer');
      expect(found.text).toContain('Mina');
      expect(found.text).not.toContain('Sara');
    },
    longTestTimeout,
  );

  it(
    'shows the matches of a search made from a later page, not an empty page',
    async () => {
      const { open, edit, drawn } = await people();
      await open();
      await edit(pathOf(drawn(), 'Pagination', undefined, 'page'), 2);
      const found = await edit(pathOf(drawn(), 'TextInput', 'Search people', 'value'), 'engineer');
      expect(found.text).toContain('Mina');
    },
    longTestTimeout,
  );
});

describe('the Overview', () => {
  it(
    'changes its figures with the period chosen',
    async () => {
      const page = await showcaseOpened(showcaseWorld(), 'overview');
      const drawn = () => lastOutput(page.sara.screen, VIEW)?.drawing;
      const quarter = (await page.open()).text;
      const year = await page.edit(pathOf(drawn(), 'SegmentedControl', 'Period', 'value'), {
        _type: 'Year',
      });
      expect(year.text).not.toEqual(quarter);
    },
    longTestTimeout,
  );
});

describe('the Settings form', () => {
  const settings = async () => {
    const page = await showcaseOpened(showcaseWorld(), 'settings');
    return { ...page, drawn: () => lastOutput(page.sara.screen, VIEW)?.drawing };
  };

  it(
    'tells a save, and shows what the process refuses instead of a saved toast',
    async () => {
      const { open, edit, press, drawn } = await settings();
      await open();
      const saved = await press(pathOf(drawn(), 'Button', 'Save changes', 'press'));
      expect(saved.told).toBe('Settings saved');

      await edit(pathOf(drawn(), 'TextInput', 'Email', 'value'), 'sara');
      const refused = await press(pathOf(drawn(), 'Button', 'Save changes', 'press'));
      expect(refused.text).toContain('Not saved');
      expect(refused.text).toContain('That email has no @.');

      await edit(pathOf(drawn(), 'TextInput', 'Email', 'value'), 'sara@example.com');
      expect((await press(pathOf(drawn(), 'Button', 'Save changes', 'press'))).text).not.toContain(
        'Not saved',
      );
    },
    longTestTimeout,
  );
});

describe('the Settings an enum keeps', () => {
  it(
    'saves topics and a digest chosen, and no digest when none is, as the process decodes them',
    async () => {
      const page = await showcaseOpened(showcaseWorld(), 'settings');
      await page.open();
      const drawn = () => lastOutput(page.sara.screen, VIEW)?.drawing;
      const save = async () =>
        (await page.press(pathOf(drawn(), 'Button', 'Save changes', 'press'))).text;
      await page.edit(pathOf(drawn(), 'CheckboxGroup', 'About', 'value'), [
        { _type: 'Budget' },
        { _type: 'Mentions' },
      ]);
      await page.edit(pathOf(drawn(), 'SingleSelect', 'Digest', 'value'), { _type: 'Daily' });
      expect(await save()).not.toContain('Not saved');
      expect(page.told()).toBe('Settings saved');

      await page.edit(pathOf(drawn(), 'SingleSelect', 'Digest', 'value'), null);
      expect(await save()).not.toContain('Not saved');
      expect(page.told()).toBe('Settings saved');
    },
    longTestTimeout,
  );
});

describe('the requests, one record every page reads', () => {
  it(
    'archives a request from its row once confirmed, which no list shows again',
    async () => {
      const { open, edit, press, send, drawn, sara } = await listing();
      await open();
      await edit(pathOf(drawn(), 'TextInput', 'Search', 'value'), 'chairs');
      await press(pathOf(drawn(), 'MenuItem', 'Archive', 'press'));
      await send({ _type: 'Opened' }, MODAL);
      const confirming = lastOutput(sara.screen, MODAL)?.drawing;
      await press(pathOf(confirming, 'Button', 'Confirm', 'press'), MODAL);
      const cleared = await press(pathOf(drawn(), 'Button', 'Clear filters', 'press'));
      expect(rowsIn(cleared.text)).not.toContain('PR-2043');
      const searched = await edit(pathOf(drawn(), 'TextInput', 'Search', 'value'), 'chairs');
      expect(rowsIn(searched.text)).toEqual([]);
    },
    longTestTimeout,
  );

  it(
    'lists a request sent back on the Purchase request page as sent back on the Requests page',
    async () => {
      const review = await showcaseOpened(showcaseWorld(), 'review');
      await review.open();
      await review.edit(OUTCOME, { _type: 'SendBack' });
      await review.press(DECIDE);

      review.tell({ _type: 'Open', page: 'requests', viewer: viewerOf('sara') });
      await review.settled();
      /** The Requests page's view: the app's second spawn. */
      const list = `${APP}/2/1`;
      const drawn = () => lastOutput(review.sara.screen, list)?.drawing;
      await review.send({ _type: 'Opened' }, list);
      await review.edit(
        pathOf(drawn(), 'SingleSelect', 'Status', 'value'),
        { _type: 'SentBack' },
        list,
      );
      expect(rowsIn(textOf(drawn()))).toContain('PR-2041');
    },
    longTestTimeout,
  );
});

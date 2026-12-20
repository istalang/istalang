/**
 * @vitest-environment happy-dom
 *
 * The page as people use it (app.tsx), over the backend in process (scenario/leave.test-kit.ts):
 * Sara opens the Leave page, fills a request and sends it; Ali, picked next, approves it from his To
 * do; Sara, picked again, follows it to its approval. What the page shows is what each view drew.
 * The shell: the menu holds the Chat and the pages, the current one marked; services start from the
 * chat.
 */

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { appBuild, MemoryStorage } from '../../host/host.test-kit.ts';
import { leaveWorld } from '../../scenario/leave.test-kit.ts';
import { openCalendar, pressDay } from '../../uikit/inputs/date-picker/date-picker.test-kit.tsx';
import { instantMotion } from '../../uikit/kit/styling/motion.test-kit.ts';
import { members } from '../installation/installation.ts';
import { App } from './app.tsx';

const build = appBuild('leave');
instantMotion();
afterEach(cleanup);

/** The page for every member, over the leave backend in process. */
async function renderPage() {
  const world = await leaveWorld(build());
  const storages = new Map(members.map(({ id }) => [id, new MemoryStorage()]));
  render(
    <App connect={(person) => world.connect(person, storages.get(person))} people={members} />,
  );
  await act(world.settled);
  return world;
}

describe('the page', () => {
  it(
    'takes a request from the Leave page to its approval, person by person',
    async () => {
      const { settled, close } = await renderPage();
      const pick = async (name: string) => {
        fireEvent.change(screen.getByRole('combobox'), {
          target: { value: members.find((member) => member.name === name)?.id },
        });
        await act(settled);
      };
      const press = async (name: string) => {
        fireEvent.click(await screen.findByRole('button', { name }));
        await act(settled);
      };
      await press('Leave');
      await screen.findByRole('group', { name: 'From' });
      pressDay(await openCalendar('From'), '2027-01-10');
      fireEvent.change(screen.getByLabelText('Days'), { target: { value: '3' } });
      await act(settled);
      await press('Send');
      await pick('Ali');
      expect(await screen.findByText('Sara: 3 days from 2027-01-10')).toBeDefined();
      await press('Approve');
      await pick('Sara');
      await waitFor(() => expect(screen.getByText('Approved')).toBeDefined());
      close();
    },
    longTestTimeout,
  );
});

describe('the shell', () => {
  it(
    'marks the page shown in the menu and starts services from the chat, not the menu',
    async () => {
      const { settled, close } = await renderPage();
      const menu = await screen.findByRole('navigation', { name: 'Pages' });
      const item = (name: string) => within(menu).findByRole('button', { name });
      expect((await item('Chat')).getAttribute('aria-current')).toBe('page');
      expect(within(menu).queryByRole('button', { name: 'Days left' })).toBeNull();
      fireEvent.click(await item('Leave'));
      await act(settled);
      expect((await item('Leave')).getAttribute('aria-current')).toBe('page');
      expect((await item('Chat')).getAttribute('aria-current')).toBe('false');
      fireEvent.click(await item('Chat'));
      fireEvent.click(await screen.findByRole('button', { name: 'Days left' }));
      await act(settled);
      const chat = screen.getByRole('region', { name: 'Chat' });
      expect(await within(chat).findByText('of 26 this year')).toBeDefined();
      close();
    },
    longTestTimeout,
  );

  it(
    "keeps the person picker in the sidebar, outside the page, and lists HR's Team leave page for HR only",
    async () => {
      const { settled, close } = await renderPage();
      const picker = await screen.findByRole('combobox');
      expect(picker.closest('aside')).not.toBeNull();
      expect(picker.closest('main')).toBeNull();
      const menu = await screen.findByRole('navigation', { name: 'Pages' });
      expect(within(menu).queryByRole('button', { name: 'Team leave' })).toBeNull();
      fireEvent.change(picker, {
        target: { value: members.find((member) => member.name === 'Hana')?.id },
      });
      await act(settled);
      const hrMenu = await screen.findByRole('navigation', { name: 'Pages' });
      fireEvent.click(await within(hrMenu).findByRole('button', { name: 'Team leave' }));
      await act(settled);
      expect(await screen.findByRole('heading', { name: 'Team leave' })).toBeDefined();
      close();
    },
    longTestTimeout,
  );
});

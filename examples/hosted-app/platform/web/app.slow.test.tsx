/**
 * @vitest-environment happy-dom
 *
 * The page as people use it (app.tsx), over the backend in process (scenario/leave.test-kit.ts):
 * Sara opens the Leave page, fills a request and sends it; Ali, picked next, approves it from his To
 * do; Sara, picked again, follows it to its approval. What the page shows is what each view drew.
 */

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import type { Build } from '../../host/build/build.ts';
import { MemoryStorage } from '../../host/host.test-kit.ts';
import { leaveBuild, leaveWorld } from '../../scenario/leave.test-kit.ts';
import { members } from '../installation/installation.ts';
import { App } from './app.tsx';

let build: Build;
beforeAll(async () => {
  build = await leaveBuild();
}, longTestTimeout);
afterEach(cleanup);

describe('the page', () => {
  it(
    'takes a request from the Leave page to its approval, person by person',
    async () => {
      const { connect, settled, close } = await leaveWorld(build);
      const storages = new Map(members.map(({ id }) => [id, new MemoryStorage()]));
      render(<App connect={(person) => connect(person, storages.get(person))} people={members} />);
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
      await act(settled);
      await press('Leave');
      fireEvent.change(await screen.findByLabelText('From'), { target: { value: '2027-01-10' } });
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

/**
 * The leave app's case begun as a test needs it: Sara asks for two days of leave in the chat, so its
 * approval waits in the approvers' Inbox, reminding them, and her request is followed in hers.
 */

import { visitorOf } from '../../scenario/visitor.ts';
import { actionRun, type World } from '../world.ts';
import type { Server } from './index.ts';
import { leaveInstallation } from './installation.ts';

export const sara = 'person-sara-7f3';
export const ali = 'a1';
export const hana = 'h1';

/** Has Sara ask `server`, in `world`, for two days of leave from 2027-01-05 in the chat. */
export async function requestLeave(world: World, server: Server): Promise<void> {
  await server.call(sara, actionRun(world.build, 'requestLeave'), {});
  const tab = visitorOf(world, server, leaveInstallation.people.memberOf(sara));
  const [form] = (await server.me(sara)).chat;
  const visit = await tab.open(form?.view ?? '');
  await tab.edit(visit, 'From', '2027-01-05');
  await tab.edit(visit, 'Days', 2n);
  await tab.press(visit, 'Send');
  tab.close();
}

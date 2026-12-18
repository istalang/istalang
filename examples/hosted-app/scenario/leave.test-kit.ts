/**
 * The leave app's case begun as a test needs it: Sara asks for two days of leave in the chat, so its
 * approval waits in the approvers' Inbox, reminding them, and her request is followed in hers.
 */

import { actionRun } from '../platform/app/slots.ts';
import type { Setting } from './scenario.ts';
import { visitorOf } from './visitor.ts';

export const sara = 'person-sara-7f3';
export const ali = 'a1';
export const hana = 'h1';

/** Has Sara ask for two days of leave from 2027-01-05 in the chat, on `on`. */
export async function requestLeave({ world, platform, server }: Setting): Promise<void> {
  await server.call(sara, actionRun(world.build, 'requestLeave'), {});
  const tab = visitorOf(world, server, platform.people.memberOf(sara));
  const [form] = (await platform.me(sara)).chat;
  const visit = await tab.open(form?.view ?? '');
  await tab.edit(visit, 'From', '2027-01-05');
  await tab.edit(visit, 'Days', 2n);
  await tab.press(visit, 'Send');
  tab.close();
}

/**
 * The sources only the supplier form imports (crm, the forms catalog), mocked, by extern key: for
 * the app and the demo's host alike. An Int crosses as a bigint.
 */

import type { Sources } from '../../../form-builder/renderer/form-session.ts';

/** The catalog's one dynamic form. */
export const questionnaire = {
  id: 'q1',
  title: 'Questionnaire',
  schema: { id: 'q1', version: '1.0.0', module: 'q1.gen' },
};

const users = [
  { id: 'u7', name: 'Anna' },
  { id: 'u8', name: 'Ben' },
];

export const supplierMocks = {
  '/pkg/src/forms/supplier/crm.users(String)': (search: string) =>
    users.filter((user) => user.name.includes(search)),
  '/pkg/src/forms/supplier/crm.user(String)': (id: string) =>
    users.find((user) => user.id === id) ?? null,
  '/pkg/src/forms/supplier/crm.creditLimit(String)': (vatId: string) =>
    vatId === 'DE123456' ? 5000n : null,
  '/pkg/src/forms/supplier/crm.orders(String)': (vatId: string) =>
    vatId === 'DE123456' ? [{ note: 'first' }, { note: null }] : [],
  '/pkg/src/forms/supplier/forms-catalog.list(String)': () => [questionnaire],
  '/pkg/src/forms/supplier/forms-catalog.get(String)': (id: string) =>
    id === questionnaire.id ? questionnaire : null,
} satisfies Sources;

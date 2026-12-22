/** What the shop gives its program: an outbox for its mail, its shelves, and a carrier. */

import { setTimeout as delay } from 'node:timers/promises';

// part: externs
export function shopExterns(database) {
  database.exec(`
    create table if not exists orders (id text primary key, status text not null);
    create table if not exists outbox (key text primary key, text text not null);
    create table if not exists shelves (item text primary key, shelf text not null);
    create table if not exists parcels (id text primary key, parcel text not null);
  `);
  const update = database.prepare('insert or replace into orders values (?, ?)');
  const post = database.prepare('insert or ignore into outbox values (?, ?)');
  const shelf = database.prepare('select shelf from shelves where item = ?');
  const book = database.prepare('insert or ignore into parcels values (?, ?)');
  const booked = database.prepare('select parcel from parcels where id = ?');
  return {
    '/pkg/orders.setStatus(String, String)': (id, status) => {
      update.run(id, status);
    },
    '/pkg/orders.sendInvoice(/pkg/orders.Order)': ({ id, euros }, { effect }) => {
      post.run(`invoice ${effect} ${id} ${euros}`, `Order ${id}: please pay ${euros} euros.`);
    },
    '/pkg/orders.shelfOf(String)': (item) => shelf.get(item)?.shelf,
    '/pkg/orders.ship(String, String)': async (id, from) => {
      await delay(100); // a carrier's API
      book.run(id, `${from}-${id}`);
      return booked.get(id).parcel;
    },
  };
}
// end

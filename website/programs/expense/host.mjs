/** The program's host: a web page per person, which shows their screen and says what they do on it. */

import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import process from 'node:process';
import { json } from 'node:stream/consumers';

// part: screens
// Each person's screen, the pages it is open in, what they did, and who waits for more of it.
const people = new Map();

function person(name) {
  if (!people.has(name)) {
    const parts = [{ _type: 'Text', text: 'Nothing yet.' }];
    people.set(name, { parts, pages: new Set(), events: [], waiting: undefined });
  }
  return people.get(name);
}

const send = (open, parts) => open.write(`data: ${JSON.stringify(parts)}\n\n`);

// Hands the oldest event to whoever waits for one.
function deliver(of) {
  if (of.waiting && of.events.length > 0) {
    of.waiting(of.events.shift());
    of.waiting = undefined;
  }
}
// end

// part: externs
export default {
  '/pkg/screen.show(String, /std/prelude.Array</pkg/screen.Part>)': (name, parts) => {
    const { pages } = Object.assign(person(name), { parts });
    for (const open of pages) {
      send(open, parts);
    }
    return null;
  },
  '/pkg/screen.nextEvent(String)': (name) =>
    new Promise((resolve) => {
      person(name).waiting = resolve;
      deliver(person(name));
    }),
  '/pkg/expense.pay(String, Int)': (name, amount) => {
    console.error(`Paid ${name} ${amount} euros.`);
    return null;
  },
};
// end

// part: server
const page = readFileSync(new URL('page.html', import.meta.url));

createServer(async (request, response) => {
  const [, name, what] = request.url.split('/');
  if (what === undefined) {
    response.setHeader('content-type', 'text/html').end(page);
  } else if (what === 'screen') {
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    person(name).pages.add(response);
    request.on('close', () => person(name).pages.delete(response));
    send(response, person(name).parts);
  } else {
    person(name).events.push(await json(request));
    deliver(person(name));
    response.end();
  }
}).listen(process.env.PORT ?? 3000);
// end

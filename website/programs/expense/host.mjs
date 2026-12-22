/** The program's host: a web page per person, which shows their screen and says what they do on it. */

import { createServer } from 'node:http';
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

const send = (page, parts) => page.write(`data: ${JSON.stringify(parts)}\n\n`);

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
    for (const page of pages) send(page, parts);
    return null;
  },
  '/pkg/screen.nextEvent(String)': (name) =>
    new Promise((resolve) => {
      person(name).waiting = resolve;
      deliver(person(name));
    }),
  '/pkg/expense.pay(String, Int)': (name, amount) => {
    process.stderr.write(`Paid ${name} ${amount} euros.\n`);
    return null;
  },
};
// end

// part: page
const page = `<!doctype html><meta charset="utf-8"><title>Expenses</title><main></main>
<script>
  const main = document.querySelector('main');
  const tell = (event) =>
    fetch(location.pathname + '/events', { method: 'POST', body: JSON.stringify(event) });
  const drawn = {
    Text: ({ text }) => Object.assign(document.createElement('p'), { textContent: text }),
    Button: ({ label }) => {
      const button = Object.assign(document.createElement('button'), { textContent: label });
      button.onclick = () => tell({ _type: 'Pressed', label });
      return button;
    },
    Input: ({ label, key, value }) => {
      const old = document.getElementById(key);
      const input = old ?? Object.assign(document.createElement('input'), { id: key });
      if (input !== document.activeElement) input.value = value;
      input.oninput = () => tell({ _type: 'Typed', key, value: input.value });
      const line = Object.assign(document.createElement('label'), { textContent: label + ' ' });
      line.append(input);
      return line;
    },
  };
  new EventSource(location.pathname + '/screen').onmessage = ({ data }) => {
    const typing = document.activeElement?.id;
    main.replaceChildren(...JSON.parse(data).map((part) => drawn[part._type](part)));
    if (typing) document.getElementById(typing)?.focus();
  };
</script>`;
// end

// part: server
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
